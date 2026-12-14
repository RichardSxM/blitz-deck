// Spec 0018 AC-2 to AC-6, AC-12, AC-14, AC-15: the ads service on the fake adapter (Jest mocks
// the adapter choice to `fake`), and on scripted adapters for the cases the fake never produces
// (an ad that never opens, a failed load, consent that changes, an SDK that throws).
import { AppState, type AppStateStatus } from 'react-native';

import * as adsFake from '@/services/adsFake';
import {
  AD_GAP_MS,
  adsRuntimeForTests,
  initAds,
  interstitialEligible,
  interstitialWouldShow,
  maybeShowConsentForm,
  maybeShowInterstitial,
  noteMatchFinished,
  onAdsRemoved,
  OPEN_WAIT_MS,
  openAdPrivacyForm,
  resetAdsForTests,
  RETRY_CAP_MS,
  RETRY_START_MS,
  showRewarded,
  type PacingInput,
} from '@/services/ads';
import type { AdCallbacks, AdConsent, AdsAdapter } from '@/services/adsPort';
import * as audio from '@/services/audio';
import * as sentry from '@/services/sentry';
import { adStore, defaultAds } from '@/stores/adStore';
import { setKeyValueForTests } from '@/stores/persist';
import { profileStore, resetProfileForTests } from '@/stores/profileStore';
import { defaultPurchase, purchaseStore } from '@/stores/purchaseStore';

const { FAKE_LOAD_MS, closeFakeAd, earnFakeReward, fakeAdScreen, resetFakeAdsForTests } = adsFake;

let appStateHandler: ((state: AppStateStatus) => void) | null = null;

beforeEach(() => {
  jest.useFakeTimers({ now: 10_000_000 });
  jest.restoreAllMocks();
  resetProfileForTests();
  setKeyValueForTests(null);
  adStore.setState({ ...defaultAds });
  purchaseStore.setState({ ...defaultPurchase });
  resetAdsForTests();
  resetFakeAdsForTests();
  appStateHandler = null;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
    appStateHandler = handler as (state: AppStateStatus) => void;
    return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
  });
});

afterEach(() => {
  resetAdsForTests();
  resetFakeAdsForTests();
  jest.useRealTimers();
});

/** Session 2 after the launch, 3 finished matches, 2 since the last ad, no recent ad. */
function seedEligible() {
  adStore.setState({ sessions: 1, matchesSinceAd: 2, lastAdAt: null });
  profileStore.getState().setMatchesForDev(3);
}

async function flush(ms = 0) {
  await jest.advanceTimersByTimeAsync(ms);
}

/** Starts the service and waits for both fake ads to load. */
async function startLoaded() {
  initAds();
  await flush(FAKE_LOAD_MS);
}

/** A fake adapter with some methods replaced. */
function withAdapter(patch: (base: AdsAdapter) => Partial<AdsAdapter>) {
  const real = adsFake.createFakeAdsAdapter;
  jest.spyOn(adsFake, 'createFakeAdsAdapter').mockImplementation(() => {
    const base = real();
    return { ...base, ...patch(base) };
  });
}

const base: PacingInput = {
  adsRemoved: false,
  canRequestAds: true,
  sessions: 2,
  matches: 3,
  matchesSinceAd: 2,
  lastAdAt: null,
  now: 1_000_000,
  loaded: true,
};

describe('pacing (AC-4)', () => {
  it('plays when every condition holds', () => {
    expect(interstitialEligible(base)).toBe(true);
  });

  it.each<[string, Partial<PacingInput>]>([
    ['ads removed', { adsRemoved: true }],
    ['no consent', { canRequestAds: false }],
    ['session 1', { sessions: 1 }],
    ['the 2nd finished match', { matches: 2 }],
    ['1 match since the last ad', { matchesSinceAd: 1 }],
    ['an ad 179 s ago', { lastAdAt: 1_000_000 - (AD_GAP_MS - 1000) }],
    ['nothing loaded', { loaded: false }],
  ])('never plays with %s', (_name, patch) => {
    expect(interstitialEligible({ ...base, ...patch })).toBe(false);
  });

  it('plays exactly 180 s after the last ad, and after a clock that went back', () => {
    expect(interstitialEligible({ ...base, lastAdAt: base.now - AD_GAP_MS })).toBe(true);
    expect(interstitialEligible({ ...base, lastAdAt: base.now + 60_000 })).toBe(true);
  });
});

describe('sessions and start (AC-2, AC-3)', () => {
  it('counts the cold launch once, even when initAds runs twice', () => {
    initAds();
    initAds();
    expect(adStore.getState().sessions).toBe(1);
  });

  it('in session 1 nothing loads and nothing shows', async () => {
    profileStore.getState().setMatchesForDev(5);
    adStore.setState({ matchesSinceAd: 5 });
    await startLoaded();
    expect(adsRuntimeForTests()).toMatchObject({ interstitial: 'idle', rewarded: 'idle' });
    expect(interstitialWouldShow()).toBe(false);
  });

  it('in session 2 both ads load once consent allows', async () => {
    seedEligible();
    await startLoaded();
    expect(adsRuntimeForTests()).toMatchObject({
      canRequestAds: true,
      interstitial: 'loaded',
      rewarded: 'loaded',
    });
  });

  it('a return after 30 minutes starts a new session, which starts the SDK', async () => {
    adStore.setState({ matchesSinceAd: 2 });
    profileStore.getState().setMatchesForDev(3);
    await startLoaded();
    expect(adsRuntimeForTests().interstitial).toBe('idle');
    appStateHandler!('background');
    jest.setSystemTime(Date.now() + 31 * 60_000);
    appStateHandler!('active');
    expect(adStore.getState().sessions).toBe(2);
    await flush(FAKE_LOAD_MS);
    expect(adsRuntimeForTests().interstitial).toBe('loaded');
  });

  it('counts a finished match', () => {
    noteMatchFinished();
    expect(adStore.getState().matchesSinceAd).toBe(1);
  });
});

describe('the between match ad (AC-4)', () => {
  it('plays, resets the pacing, mutes the sound, and lets the action run when it closes', async () => {
    seedEligible();
    await startLoaded();
    const duck = jest.spyOn(audio, 'duck');
    const unduck = jest.spyOn(audio, 'unduck');
    const done = jest.fn();
    void maybeShowInterstitial('home').then(done);
    await flush();
    expect(fakeAdScreen.getState().ad?.format).toBe('interstitial');
    expect(adStore.getState()).toMatchObject({ lastAdAt: Date.now(), matchesSinceAd: 0 });
    expect(duck).toHaveBeenCalledTimes(1);
    await flush(10_000);
    expect(done).not.toHaveBeenCalled();
    closeFakeAd();
    await flush();
    expect(done).toHaveBeenCalledTimes(1);
    expect(unduck).toHaveBeenCalledTimes(1);
    expect(interstitialWouldShow()).toBe(false);
  });

  it('resolves at once when no ad is due', async () => {
    await startLoaded();
    const done = jest.fn();
    void maybeShowInterstitial('rematch').then(done);
    await flush();
    expect(done).toHaveBeenCalled();
    expect(fakeAdScreen.getState().ad).toBeNull();
  });

  it('runs the action after 3 s when the ad never opens; a late open still resets the pacing', async () => {
    let late: AdCallbacks | null = null;
    withAdapter((b) => ({
      createAd: (format, callbacks) => {
        const handle = b.createAd(format, callbacks);
        return { load: handle.load, show: () => void (late = callbacks) };
      },
    }));
    seedEligible();
    await startLoaded();
    const done = jest.fn();
    void maybeShowInterstitial('home').then(done);
    await flush(OPEN_WAIT_MS - 1);
    expect(done).not.toHaveBeenCalled();
    await flush(1);
    expect(done).toHaveBeenCalledTimes(1);
    (late as AdCallbacks | null)?.onOpened();
    expect(adStore.getState().lastAdAt).toBe(Date.now());
  });

  it('a second call while one is opening resolves at once and shows nothing more', async () => {
    seedEligible();
    await startLoaded();
    const first = jest.fn();
    const second = jest.fn();
    void maybeShowInterstitial('home').then(first);
    void maybeShowInterstitial('home').then(second);
    await flush();
    expect(second).toHaveBeenCalled();
    expect(first).not.toHaveBeenCalled();
    closeFakeAd();
    await flush();
    expect(first).toHaveBeenCalled();
  });
});

describe('Remove ads mid load (AC-5)', () => {
  it('throws away a loaded interstitial and loads no new one', async () => {
    seedEligible();
    await startLoaded();
    purchaseStore.getState().markOwned(Date.now());
    onAdsRemoved();
    expect(adsRuntimeForTests().interstitial).toBe('idle');
    await flush(RETRY_CAP_MS * 2);
    expect(adsRuntimeForTests().interstitial).toBe('idle');
    expect(adsRuntimeForTests().rewarded).toBe('loaded');
  });

  it('ignores the result of one still loading', async () => {
    seedEligible();
    initAds();
    await flush();
    expect(adsRuntimeForTests().interstitial).toBe('loading');
    purchaseStore.getState().markOwned(Date.now());
    await flush(FAKE_LOAD_MS);
    expect(adsRuntimeForTests().interstitial).toBe('idle');
  });

  it('lets one already on screen finish normally', async () => {
    seedEligible();
    await startLoaded();
    const done = jest.fn();
    void maybeShowInterstitial('home').then(done);
    await flush();
    purchaseStore.getState().markOwned(Date.now());
    expect(fakeAdScreen.getState().ad).not.toBeNull();
    closeFakeAd();
    await flush(FAKE_LOAD_MS);
    expect(done).toHaveBeenCalled();
    expect(adsRuntimeForTests().interstitial).toBe('idle');
  });
});

describe('load retry (AC-5)', () => {
  it('doubles from 30 s to a 5 minute cap, and resets after a success', async () => {
    const loads: number[] = [];
    let fail = true;
    withAdapter(() => ({
      createAd: (_format, callbacks) => ({
        load: () => {
          loads.push(Date.now());
          if (fail) callbacks.onLoadFailed(new Error('no fill'));
          else callbacks.onLoaded();
        },
        show: () => undefined,
      }),
    }));
    seedEligible();
    initAds();
    await flush();
    const start = Date.now();
    await flush(RETRY_START_MS + 60_000 + 120_000 + 240_000 + RETRY_CAP_MS);
    // Two formats load in step, so take every other stamp (the interstitial's).
    const gaps = loads
      .filter((_t, i) => i % 2 === 0)
      .map((t, i, all) => (i === 0 ? t - start : t - all[i - 1]!));
    expect(gaps.slice(1)).toEqual([30_000, 60_000, 120_000, 240_000, RETRY_CAP_MS]);
    fail = false;
    await flush(RETRY_CAP_MS);
    expect(adsRuntimeForTests().interstitial).toBe('loaded');
  });
});

describe('consent (AC-3, AC-12)', () => {
  function consentAdapter(initial: AdConsent, afterForm: AdConsent) {
    const form = jest.fn(() => Promise.resolve(afterForm));
    const privacy = jest.fn(() =>
      Promise.resolve({ canRequestAds: false, privacyOptionsRequired: true }),
    );
    withAdapter(() => ({
      requestConsentInfo: () => Promise.resolve(initial),
      showConsentFormIfRequired: form,
      showPrivacyOptionsForm: privacy,
    }));
    return { form, privacy };
  }

  it('never shows the form in session 1', async () => {
    const { form } = consentAdapter(
      { canRequestAds: false, privacyOptionsRequired: false },
      { canRequestAds: true, privacyOptionsRequired: true },
    );
    initAds();
    await maybeShowConsentForm();
    expect(form).not.toHaveBeenCalled();
  });

  it('shows the form once per session from session 2, and nothing loads before consent', async () => {
    const { form } = consentAdapter(
      { canRequestAds: false, privacyOptionsRequired: false },
      { canRequestAds: true, privacyOptionsRequired: true },
    );
    seedEligible();
    initAds();
    await flush(FAKE_LOAD_MS);
    expect(adsRuntimeForTests().interstitial).toBe('idle');
    await maybeShowConsentForm();
    await maybeShowConsentForm();
    expect(form).toHaveBeenCalledTimes(1);
    await flush(FAKE_LOAD_MS);
    expect(adsRuntimeForTests()).toMatchObject({
      canRequestAds: true,
      privacyRequired: true,
      interstitial: 'loaded',
    });
  });

  it('the privacy form turning consent off drops loaded ads and stops loading', async () => {
    const { privacy } = consentAdapter(
      { canRequestAds: true, privacyOptionsRequired: true },
      { canRequestAds: true, privacyOptionsRequired: true },
    );
    seedEligible();
    await startLoaded();
    expect(adsRuntimeForTests().rewarded).toBe('loaded');
    await openAdPrivacyForm();
    expect(privacy).toHaveBeenCalled();
    expect(adsRuntimeForTests()).toMatchObject({
      canRequestAds: false,
      interstitial: 'idle',
      rewarded: 'idle',
    });
    await flush(RETRY_CAP_MS);
    expect(adsRuntimeForTests().rewarded).toBe('idle');
  });
});

describe('the reward ad (AC-6)', () => {
  it('grants on the earned event, once, resets the pacing and resolves earned', async () => {
    seedEligible();
    await startLoaded();
    const grant = jest.fn();
    const outcome = showRewarded(grant);
    await flush();
    expect(adStore.getState().lastAdAt).toBe(Date.now());
    earnFakeReward();
    await expect(outcome).resolves.toBe('earned');
    expect(grant).toHaveBeenCalledTimes(1);
  });

  it('closing before the reward grants nothing', async () => {
    seedEligible();
    await startLoaded();
    const grant = jest.fn();
    const outcome = showRewarded(grant);
    await flush();
    closeFakeAd();
    await expect(outcome).resolves.toBe('closed');
    expect(grant).not.toHaveBeenCalled();
  });

  it('is never ready in session 1', async () => {
    await startLoaded();
    await expect(showRewarded(jest.fn())).resolves.toBe('failed');
  });
});

describe('faults (AC-14)', () => {
  it('an SDK that throws everywhere never throws to the caller and reports once', async () => {
    const report = jest.spyOn(sentry, 'reportError').mockImplementation(() => undefined);
    const boom = () => {
      throw new Error('sdk down');
    };
    withAdapter(() => ({
      requestConsentInfo: boom,
      showConsentFormIfRequired: boom,
      showPrivacyOptionsForm: boom,
      initialize: boom,
      createAd: boom,
    }));
    seedEligible();
    expect(() => initAds()).not.toThrow();
    await flush(FAKE_LOAD_MS);
    await expect(maybeShowConsentForm()).resolves.toBeUndefined();
    await expect(openAdPrivacyForm()).resolves.toBeUndefined();
    await expect(maybeShowInterstitial('home')).resolves.toBeUndefined();
    await expect(showRewarded(jest.fn())).resolves.toBe('failed');
    expect(report).toHaveBeenCalledTimes(1);
    expect(report.mock.calls[0]![1]).toMatchObject({ area: 'ads' });
  });
});
