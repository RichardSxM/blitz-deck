// Spec 0018 AC-17: the fake ads adapter for Expo Go, the e2e build and Jest. Consent always
// allows ads and needs no privacy row. Each ad is "loaded" 2 s after a load. Showing one puts it
// in `fakeAdScreen`, which `FakeAdHost` (mounted in the root layout) draws as a full screen
// "Test ad"; its buttons call `closeFakeAd` and `earnFakeReward`. Never used in production.

import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

import type { AdCallbacks, AdConsent, AdFormat, AdHandle, AdsAdapter } from './adsPort';

/** AC-17: a fake ad is ready this long after a load. */
export const FAKE_LOAD_MS = 2000;
/** AC-17: the fake ad's close button is enabled after this long. */
export const FAKE_CLOSE_DELAY_MS = 1000;
export const FAKE_AD_TITLE = 'Test ad';

interface FakeAdOnScreen {
  format: AdFormat;
  callbacks: AdCallbacks;
}

/** The fake ad on screen, if any. */
export const fakeAdScreen = createStore<{ ad: FakeAdOnScreen | null }>(() => ({ ad: null }));

/** The format of the fake ad on screen, or null. A plain value, so the selector is stable. */
export function useFakeAd(): AdFormat | null {
  return useStore(fakeAdScreen, (s) => s.ad?.format ?? null);
}

const timers = new Set<ReturnType<typeof setTimeout>>();

function later(fn: () => void, ms: number) {
  const timer = setTimeout(() => {
    timers.delete(timer);
    fn();
  }, ms);
  timers.add(timer);
}

const CONSENT: AdConsent = { canRequestAds: true, privacyOptionsRequired: false };

export function createFakeAdsAdapter(): AdsAdapter {
  return {
    kind: 'fake',
    requestConsentInfo: () => Promise.resolve(CONSENT),
    showConsentFormIfRequired: () => Promise.resolve(CONSENT),
    showPrivacyOptionsForm: () => Promise.resolve(CONSENT),
    initialize: () => Promise.resolve(),
    createAd(format, callbacks): AdHandle {
      let loaded = false;
      return {
        load() {
          later(() => {
            loaded = true;
            callbacks.onLoaded();
          }, FAKE_LOAD_MS);
        },
        show() {
          if (!loaded || fakeAdScreen.getState().ad) {
            callbacks.onShowFailed(new Error('fake ad not ready'));
            return;
          }
          loaded = false;
          fakeAdScreen.setState({ ad: { format, callbacks } });
          callbacks.onOpened();
        },
      };
    },
  };
}

/** `fake-ad-close`: closes the ad on screen with no reward. */
export function closeFakeAd(): void {
  const ad = fakeAdScreen.getState().ad;
  if (!ad) return;
  fakeAdScreen.setState({ ad: null });
  ad.callbacks.onClosed();
}

/** `fake-ad-reward`: grants the reward, then closes (AC-17). */
export function earnFakeReward(): void {
  const ad = fakeAdScreen.getState().ad;
  if (!ad || ad.format !== 'rewarded') return;
  ad.callbacks.onEarned();
  closeFakeAd();
}

/** Test only: clear the screen and every pending load. */
export function resetFakeAdsForTests(): void {
  for (const timer of timers) clearTimeout(timer);
  timers.clear();
  fakeAdScreen.setState({ ad: null });
}
