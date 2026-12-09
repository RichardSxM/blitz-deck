// The ads service (spec 0018): sessions, Google consent (UMP), pacing, loading with retry, the
// between match ad, the reward ad and the ad privacy row. The only file that imports
// `react-native-google-mobile-ads` (AC-1, enforced by ESLint). It picks an adapter once, at
// `initAds()`: the native SDK in dev, preview and production builds, the fake in Expo Go, the e2e
// build and Jest. Every SDK call is wrapped: a fault reports once per session and means "no ad"
// (AC-14). Nothing ad related starts before `canRequestAds()` is true and `sessions >= 2` (AC-3).

import Constants from 'expo-constants';
import {
  AppState,
  Platform,
  type AppStateStatus,
  type NativeEventSubscription,
} from 'react-native';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

import { adStore } from '@/stores/adStore';
import { profileStore } from '@/stores/profileStore';
import { purchaseStore } from '@/stores/purchaseStore';

import { chooseAdapter } from './adapterChoice';
import { createFakeAdsAdapter } from './adsFake';
import type { AdCallbacks, AdConsent, AdFormat, AdHandle, AdsAdapter } from './adsPort';
import { track } from './analytics';
import { duck, unduck } from './audio';
import { reportError } from './sentry';

export type { AdFormat } from './adsPort';

/** AC-4: a forced ad needs this many sessions, finished matches and matches since the last ad. */
export const MIN_SESSIONS = 2;
export const MIN_MATCHES = 3;
export const MATCHES_BETWEEN_ADS = 2;
/** AC-4: at least this long between any two ads. */
export const AD_GAP_MS = 180_000;
/** AC-4: the action runs anyway if the ad hasn't opened by then. */
export const OPEN_WAIT_MS = 3000;
/** AC-5: the load retry gap doubles from this, up to the cap. */
export const RETRY_START_MS = 30_000;
export const RETRY_CAP_MS = 5 * 60_000;

export type InterstitialPlacement = 'rematch' | 'home';
export type RewardOutcome = 'earned' | 'closed' | 'failed';
type SlotState = 'idle' | 'loading' | 'loaded' | 'showing';

interface Runtime {
  canRequestAds: boolean;
  privacyRequired: boolean;
  interstitial: SlotState;
  rewarded: SlotState;
}

const initialRuntime: Runtime = {
  canRequestAds: false,
  privacyRequired: false,
  interstitial: 'idle',
  rewarded: 'idle',
};

/** The live ad state the hooks read. Memory only. */
const runtime = createStore<Runtime>(() => ({ ...initialRuntime }));

interface Slot {
  format: AdFormat;
  handle: AdHandle | null;
  retryMs: number;
  retry: ReturnType<typeof setTimeout> | null;
  /** The current show: called once on close or fail. */
  finish: ((outcome: 'closed' | 'failed') => void) | null;
  placement: InterstitialPlacement | 'result';
  opened: boolean;
  earned: boolean;
  onEarned: (() => void) | null;
}

function newSlot(format: AdFormat): Slot {
  return {
    format,
    handle: null,
    retryMs: RETRY_START_MS,
    retry: null,
    finish: null,
    placement: format === 'rewarded' ? 'result' : 'home',
    opened: false,
    earned: false,
    onEarned: null,
  };
}

let adapter: AdsAdapter | null = null;
let initialized = false;
let sdkStarting = false;
let sdkReady = false;
let reported = false;
let consentInfo: Promise<void> | null = null;
/** AC-3: the session number the consent form was tried in (one try per session). */
let formTriedSession = -1;
let slots: Record<AdFormat, Slot> = {
  interstitial: newSlot('interstitial'),
  rewarded: newSlot('rewarded'),
};
let unsubscribe: (() => void)[] = [];

// ---------------------------------------------------------------------------
// Faults (AC-14)

function reportOnce(action: string, error: unknown): void {
  if (reported) return;
  reported = true;
  try {
    reportError(error, { area: 'ads', action });
  } catch {
    // Reporting must never throw into the app.
  }
}

function safely(action: string, fn: () => void): void {
  try {
    fn();
  } catch (error) {
    reportOnce(action, error);
  }
}

// ---------------------------------------------------------------------------
// Pacing (AC-4)

export interface PacingInput {
  adsRemoved: boolean;
  canRequestAds: boolean;
  sessions: number;
  matches: number;
  matchesSinceAd: number;
  lastAdAt: number | null;
  now: number;
  loaded: boolean;
}

/**
 * AC-4: every condition for a forced ad. A clock that went back (a negative gap) counts as
 * enough time passed, so a wrong clock never blocks ads forever.
 */
export function interstitialEligible(input: PacingInput): boolean {
  const gap = input.lastAdAt === null ? Infinity : input.now - input.lastAdAt;
  return (
    !input.adsRemoved &&
    input.canRequestAds &&
    input.sessions >= MIN_SESSIONS &&
    input.matches >= MIN_MATCHES &&
    input.matchesSinceAd >= MATCHES_BETWEEN_ADS &&
    (gap >= AD_GAP_MS || gap < 0) &&
    input.loaded
  );
}

function pacingNow(): PacingInput {
  const ads = adStore.getState();
  const r = runtime.getState();
  return {
    adsRemoved: purchaseStore.getState().adsRemoved,
    canRequestAds: r.canRequestAds,
    sessions: ads.sessions,
    matches: profileStore.getState().stats.matches,
    matchesSinceAd: ads.matchesSinceAd,
    lastAdAt: ads.lastAdAt,
    now: Date.now(),
    loaded: r.interstitial === 'loaded',
  };
}

/** AC-4, AC-11: leaving the results now would play a forced ad. */
export function interstitialWouldShow(): boolean {
  try {
    return interstitialEligible(pacingNow());
  } catch (error) {
    reportOnce('pacing', error);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Loading (AC-5)

function setSlot(format: AdFormat, state: SlotState): void {
  runtime.setState({ [format]: state } as Pick<Runtime, AdFormat>);
}

function slotState(format: AdFormat): SlotState {
  return runtime.getState()[format];
}

function clearRetry(slot: Slot): void {
  if (slot.retry) clearTimeout(slot.retry);
  slot.retry = null;
}

function wanted(format: AdFormat): boolean {
  if (!sdkReady || !runtime.getState().canRequestAds) return false;
  return format === 'rewarded' || !purchaseStore.getState().adsRemoved;
}

function scheduleRetry(slot: Slot): void {
  clearRetry(slot);
  if (!wanted(slot.format)) return;
  const wait = slot.retryMs;
  slot.retryMs = Math.min(slot.retryMs * 2, RETRY_CAP_MS);
  slot.retry = setTimeout(() => {
    slot.retry = null;
    load(slot.format);
  }, wait);
}

function callbacksFor(slot: Slot): AdCallbacks {
  const finish = (outcome: 'closed' | 'failed') => {
    const done = slot.finish;
    slot.finish = null;
    slot.onEarned = null;
    done?.(outcome);
  };
  return {
    onLoaded: () => {
      if (slotState(slot.format) !== 'loading') return;
      // Ads removed or consent withdrawn while it loaded: the result is ignored (AC-5, AC-12).
      if (!wanted(slot.format)) {
        setSlot(slot.format, 'idle');
        return;
      }
      slot.retryMs = RETRY_START_MS;
      setSlot(slot.format, 'loaded');
    },
    onLoadFailed: (error) => {
      if (slotState(slot.format) !== 'loading') return;
      // No fill or offline is normal: no report, the retry handles it.
      void error;
      setSlot(slot.format, 'idle');
      scheduleRetry(slot);
    },
    onOpened: () => {
      if (slot.opened) return;
      slot.opened = true;
      setSlot(slot.format, 'showing');
      // AC-4, AC-6: any ad opening resets the pacing, even one that opened after the 3 s wait.
      safely('opened', () => adStore.getState().noteAdShown(Date.now()));
      safely('duck', duck);
      track({
        name: 'ad_shown',
        props:
          slot.format === 'rewarded'
            ? { format: 'rewarded', placement: 'result' }
            : {
                format: 'interstitial',
                placement: slot.placement === 'result' ? 'home' : slot.placement,
              },
      });
    },
    onClosed: () => {
      slot.opened = false;
      safely('unduck', unduck);
      setSlot(slot.format, 'idle');
      finish('closed');
      load(slot.format);
    },
    onShowFailed: (error) => {
      slot.opened = false;
      safely('unduck', unduck);
      void error;
      setSlot(slot.format, 'idle');
      finish('failed');
      scheduleRetry(slot);
    },
    onEarned: () => {
      if (slot.format !== 'rewarded' || slot.earned) return;
      slot.earned = true;
      const grant = slot.onEarned;
      slot.onEarned = null;
      safely('reward', () => grant?.());
    },
  };
}

function load(format: AdFormat): void {
  const slot = slots[format];
  if (!adapter || !wanted(format) || slotState(format) !== 'idle') return;
  clearRetry(slot);
  try {
    slot.handle ??= adapter.createAd(format, callbacksFor(slot));
    setSlot(format, 'loading');
    slot.handle.load();
  } catch (error) {
    reportOnce('load', error);
    setSlot(format, 'idle');
    scheduleRetry(slot);
  }
}

/** Drops loaded ads and stops the retries (consent withdrawn, AC-12). Ads on screen finish. */
function dropAll(): void {
  for (const slot of Object.values(slots)) {
    clearRetry(slot);
    if (slotState(slot.format) !== 'showing') setSlot(slot.format, 'idle');
  }
}

/**
 * AC-5: every path that turns `adsRemoved` on calls this. A loaded interstitial is thrown away,
 * one still loading is ignored, its retry is cancelled and no new one loads. One already on
 * screen finishes normally. The reward ad is untouched.
 */
export function onAdsRemoved(): void {
  const slot = slots.interstitial;
  clearRetry(slot);
  const state = slotState('interstitial');
  if (state === 'loaded' || state === 'loading') setSlot('interstitial', 'idle');
}

// ---------------------------------------------------------------------------
// Consent and start (AC-3, AC-12)

function applyConsent(consent: AdConsent): void {
  const was = runtime.getState().canRequestAds;
  runtime.setState({
    canRequestAds: consent.canRequestAds === true,
    privacyRequired: consent.privacyOptionsRequired === true,
  });
  if (!consent.canRequestAds) {
    dropAll();
    return;
  }
  if (!was) {
    tryStart();
    load('interstitial');
    load('rewarded');
  }
}

/** AC-3: the SDK starts once consent allows it and this is session 2 or later. */
function tryStart(): void {
  if (!adapter || sdkStarting || !runtime.getState().canRequestAds) return;
  if (adStore.getState().sessions < MIN_SESSIONS) return;
  sdkStarting = true;
  const target = adapter;
  void (async () => {
    try {
      await target.initialize();
      sdkReady = true;
      load('interstitial');
      load('rewarded');
    } catch (error) {
      reportOnce('initialize', error);
    }
  })();
}

function onAppState(state: AppStateStatus): void {
  const now = Date.now();
  safely('session', () => {
    if (state === 'background') adStore.getState().noteBackground(now);
    else if (state === 'active') adStore.getState().noteActive(now);
  });
}

// ---------------------------------------------------------------------------
// The native adapter (AdMob and UMP), loaded lazily so Expo Go never touches the native module.

type AdsSdk = typeof import('react-native-google-mobile-ads');

interface AdUnits {
  interstitial: string;
  rewarded: string;
}

interface NativeAd {
  load(): void;
  show(): Promise<void>;
  addAdEventListener(type: string, listener: (payload?: unknown) => void): () => void;
}

/* eslint-disable @typescript-eslint/no-require-imports -- AC-1: the SDK loads lazily inside the native adapter, so Expo Go and Jest never load the native module. */
function loadAdsSdk(): AdsSdk {
  return require('react-native-google-mobile-ads') as AdsSdk;
}
/* eslint-enable @typescript-eslint/no-require-imports */

/**
 * AC-16: this platform's ad units from `VARIANTS` (`extra.adUnits`): real ones in production,
 * Google's test units everywhere else. Null when missing, which means no ads.
 */
function adUnits(): AdUnits | null {
  const all = Constants.expoConfig?.extra?.adUnits as Partial<Record<string, AdUnits>> | undefined;
  const mine = all?.[Platform.OS];
  return mine && typeof mine.interstitial === 'string' && typeof mine.rewarded === 'string'
    ? mine
    : null;
}

/**
 * AC-20: the EEA debug mode for checking the form on a dev build. Dev builds only (`__DEV__` is
 * false in every release build), and only with a test device ID set.
 */
function consentDebugOptions(sdk: AdsSdk) {
  const device = process.env.EXPO_PUBLIC_ADS_DEBUG_DEVICE;
  if (!__DEV__ || !device) return {};
  return {
    debugGeography: sdk.AdsConsentDebugGeography.EEA,
    testDeviceIdentifiers: [device],
  };
}

function toConsent(
  sdk: AdsSdk,
  info: { canRequestAds: boolean; privacyOptionsRequirementStatus: string },
): AdConsent {
  return {
    canRequestAds: info.canRequestAds === true,
    privacyOptionsRequired:
      info.privacyOptionsRequirementStatus ===
      sdk.AdsConsentPrivacyOptionsRequirementStatus.REQUIRED,
  };
}

/** Exported for the adapter contract suite, which runs it on a mocked SDK. */
export function createNativeAdsAdapter(): AdsAdapter | null {
  const units = adUnits();
  if (!units) return null;
  const sdk = loadAdsSdk();
  const consent = sdk.AdsConsent;
  return {
    kind: 'native',
    requestConsentInfo: async () =>
      toConsent(sdk, await consent.requestInfoUpdate(consentDebugOptions(sdk))),
    showConsentFormIfRequired: async () =>
      toConsent(sdk, await consent.loadAndShowConsentFormIfRequired()),
    showPrivacyOptionsForm: async () => {
      await consent.showPrivacyOptionsForm();
      return toConsent(sdk, await consent.getConsentInfo());
    },
    initialize: async () => {
      // AC-3: PG content, with no child directed or under age tag (the audience is 13 and up).
      await sdk.default().setRequestConfiguration({
        maxAdContentRating: sdk.MaxAdContentRating.PG,
      });
      await sdk.default().initialize();
    },
    createAd(format, callbacks) {
      // Both ad classes share these members; one plain shape keeps the listeners simple.
      const ad = (format === 'rewarded'
        ? sdk.RewardedAd.createForAdRequest(units.rewarded)
        : sdk.InterstitialAd.createForAdRequest(units.interstitial)) as unknown as NativeAd;
      let showing = false;
      const showFailed = (error: unknown) => {
        if (!showing) return;
        showing = false;
        callbacks.onShowFailed(error);
      };
      if (format === 'rewarded') {
        ad.addAdEventListener(sdk.RewardedAdEventType.LOADED, () => callbacks.onLoaded());
        ad.addAdEventListener(sdk.RewardedAdEventType.EARNED_REWARD, () => callbacks.onEarned());
      } else {
        ad.addAdEventListener(sdk.AdEventType.LOADED, () => callbacks.onLoaded());
      }
      ad.addAdEventListener(sdk.AdEventType.OPENED, () => callbacks.onOpened());
      ad.addAdEventListener(sdk.AdEventType.CLOSED, () => {
        showing = false;
        callbacks.onClosed();
      });
      ad.addAdEventListener(sdk.AdEventType.ERROR, (error) => {
        // Branch on the phase, never the legacy code: a show error gets no CLOSED after it.
        const phase = (error as { phase?: string } | undefined)?.phase;
        if (showing || phase === 'show') showFailed(error);
        else callbacks.onLoadFailed(error);
      });
      return {
        load: () => ad.load(),
        show: () => {
          showing = true;
          ad.show().catch(showFailed);
        },
      };
    },
  };
}

function pickAdapter(): AdsAdapter | null {
  try {
    return chooseAdapter() === 'fake' ? createFakeAdsAdapter() : createNativeAdsAdapter();
  } catch (error) {
    reportOnce('adapter', error);
    return null;
  }
}

/**
 * Called once from the root layout after the first screen renders. Counts the cold launch as a
 * session (AC-2), listens for app state moves, and starts the consent info update (AC-3). A
 * second call (strict mode, a hot reload) does nothing.
 */
export function initAds(): void {
  if (initialized) return;
  initialized = true;
  safely('session', () => adStore.getState().noteLaunch(Date.now()));
  let app: NativeEventSubscription | null = null;
  safely('appState', () => {
    app = AppState.addEventListener('change', onAppState);
  });
  const sessions = adStore.subscribe((s, prev) => {
    if (s.sessions !== prev.sessions) tryStart();
  });
  const purchases = purchaseStore.subscribe((s, prev) => {
    if (s.adsRemoved && !prev.adsRemoved) onAdsRemoved();
    else if (!s.adsRemoved && prev.adsRemoved) load('interstitial');
  });
  unsubscribe = [() => app?.remove(), sessions, purchases];

  adapter = pickAdapter();
  const target = adapter;
  if (!target) return;
  consentInfo = (async () => {
    try {
      applyConsent(await target.requestConsentInfo());
    } catch (error) {
      reportOnce('consent_info', error);
    }
  })();
}

/**
 * AC-3: Home calls this on focus when no #17 card is pending. From session 2 on, the first call
 * per session waits for the info update, then shows Google's form if the law requires it.
 */
export async function maybeShowConsentForm(): Promise<void> {
  const target = adapter;
  if (!target || !consentInfo) return;
  const sessions = adStore.getState().sessions;
  if (sessions < MIN_SESSIONS || formTriedSession === sessions) return;
  formTriedSession = sessions;
  try {
    await consentInfo;
    applyConsent(await target.showConsentFormIfRequired());
  } catch (error) {
    reportOnce('consent_form', error);
  }
}

/** AC-12: opens Google's privacy options form, then reads consent again. */
export async function openAdPrivacyForm(): Promise<void> {
  const target = adapter;
  if (!target) return;
  try {
    applyConsent(await target.showPrivacyOptionsForm());
  } catch (error) {
    reportOnce('privacy_form', error);
  }
}

// ---------------------------------------------------------------------------
// Showing (AC-4, AC-6)

/**
 * AC-4: called on the results panel's Rematch or Home tap. Resolves when the caller may run its
 * action: at once when no ad plays, when the ad closes or fails, or after 3 s if it never opened.
 */
export function maybeShowInterstitial(placement: InterstitialPlacement): Promise<void> {
  const slot = slots.interstitial;
  if (slot.finish || !interstitialWouldShow() || !slot.handle) return Promise.resolve();
  const handle = slot.handle;
  return new Promise<void>((resolve) => {
    let done = false;
    const end = () => {
      if (done) return;
      done = true;
      clearTimeout(wait);
      resolve();
    };
    const wait = setTimeout(() => {
      // The ad never opened: the tap's action runs. A late open still resets the pacing.
      if (!slot.opened) end();
    }, OPEN_WAIT_MS);
    slot.placement = placement;
    slot.opened = false;
    slot.finish = end;
    try {
      handle.show();
    } catch (error) {
      reportOnce('show', error);
      slot.finish = null;
      setSlot('interstitial', 'idle');
      scheduleRetry(slot);
      end();
    }
  });
}

/** AC-6: a reward ad can be offered now (loaded, consent, session 2 or later). */
export function rewardedReady(): boolean {
  const r = runtime.getState();
  return r.rewarded === 'loaded' && r.canRequestAds && adStore.getState().sessions >= MIN_SESSIONS;
}

export function useRewardedReady(): boolean {
  const ready = useStore(runtime, (r) => r.rewarded === 'loaded' && r.canRequestAds);
  const sessions = useStore(adStore, (s) => s.sessions);
  return ready && sessions >= MIN_SESSIONS;
}

/**
 * AC-6: shows the reward ad. `onEarned` runs on the SDK's earned event, at most once, even if
 * the ad is never closed. Resolves on close (`earned` or `closed`) or on a failure.
 */
export function showRewarded(onEarned: () => void): Promise<RewardOutcome> {
  const slot = slots.rewarded;
  if (slot.finish || !rewardedReady() || !slot.handle) return Promise.resolve('failed');
  const handle = slot.handle;
  return new Promise<RewardOutcome>((resolve) => {
    slot.earned = false;
    slot.opened = false;
    slot.onEarned = onEarned;
    slot.finish = (outcome) => {
      if (slot.earned) resolve('earned');
      else resolve(outcome);
    };
    try {
      handle.show();
    } catch (error) {
      reportOnce('show', error);
      slot.finish = null;
      slot.onEarned = null;
      setSlot('rewarded', 'idle');
      scheduleRetry(slot);
      resolve('failed');
    }
  });
}

export function useAdPrivacyRequired(): boolean {
  return useStore(runtime, (r) => r.privacyRequired);
}

/** AC-5: the runner's `onMatchFinished` dep. */
export function noteMatchFinished(): void {
  safely('match', () => adStore.getState().noteMatchFinished());
}

/** Test only: forget the adapter, the timers and every session flag. */
export function resetAdsForTests(): void {
  for (const off of unsubscribe) off();
  unsubscribe = [];
  for (const slot of Object.values(slots)) clearRetry(slot);
  slots = { interstitial: newSlot('interstitial'), rewarded: newSlot('rewarded') };
  runtime.setState({ ...initialRuntime });
  adapter = null;
  initialized = sdkStarting = sdkReady = reported = false;
  consentInfo = null;
  formTriedSession = -1;
}

/** Test only: the live state. */
export function adsRuntimeForTests(): Runtime {
  return runtime.getState();
}
