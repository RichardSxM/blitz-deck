// Product analytics (spec 0017): PostHog Cloud EU, off until the player says yes.
//
// This is the only module that imports `posthog-react-native` (AC-6, enforced by ESLint). The
// privacy record (`privacyStore`) is the single source of truth. The PostHog client is created
// only once analytics is allowed (a yes at the current `CONSENT_VERSION`), so nothing at all,
// not even PostHog's startup config request, reaches PostHog before a yes. (Spec 0017 AC-7 had
// the client created at every launch and opted out; the SDK still fetches its remote config
// while opted out, so the build creates it lazily instead, at your call on 2026-12-08.)
//
// No export ever throws. The first SDK failure reports once with `reportError` and turns
// analytics off for the rest of the session. A dev build without `EXPO_PUBLIC_ANALYTICS_SEND=1`
// logs each call to the console and sends nothing.

import Constants from 'expo-constants';
import type { PostHog, PostHogCustomStorage, PostHogOptions } from 'posthog-react-native';

import { ENGINE_VERSION } from '@/engine/version';
import { kvStorage } from '@/stores/persist';
import { privacyStore } from '@/stores/privacyStore';

import type { AnalyticsEvent, ScreenName } from './analyticsEvents';
import { reportError } from './sentry';

export type { AnalyticsEvent, ScreenName } from './analyticsEvents';

/** Raise it when the purposes a yes covers change (#18 ads may): a yes to an older one is asked again. */
export const CONSENT_VERSION = 1;

export const POSTHOG_HOST = 'https://eu.i.posthog.com';

interface Config {
  key: string | null;
  /** False in a dev build without `EXPO_PUBLIC_ANALYTICS_SEND=1`: calls only log. */
  sending: boolean;
}

function readConfig(): Config {
  const raw: unknown = Constants.expoConfig?.extra?.posthogKey;
  const key = typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : null;
  return { key, sending: !__DEV__ || process.env.EXPO_PUBLIC_ANALYTICS_SEND === '1' };
}

let config: Config = readConfig();
let client: PostHog | null = null;
/** The first SDK failure was reported; analytics stays off for the rest of the session. */
let reported = false;
/** Consent changes run one after another, so fast toggling ends in the last state chosen. */
let chain: Promise<void> = Promise.resolve();

// ---------------------------------------------------------------------------
// The consent rule (AC-3)

/** True when the card should show: never answered, or a yes to an older consent version. */
export function needsConsent(): boolean {
  const { analytics, consentVersion } = privacyStore.getState();
  if (analytics === 'unanswered') return true;
  return analytics === 'granted' && (consentVersion ?? 0) < CONSENT_VERSION;
}

/** True only for a yes to the current consent version. */
export function isAnalyticsAllowed(): boolean {
  const { analytics, consentVersion } = privacyStore.getState();
  return analytics === 'granted' && consentVersion === CONSENT_VERSION;
}

// ---------------------------------------------------------------------------
// Storage: PostHog's own state (its anonymous ID, opt out flag and event queue) in `kvStorage`
// (MMKV, or memory in Expo Go). Every key PostHog writes is listed under `INDEX_KEY`, so a "no"
// can delete all of it even when no client is running (AC-13).

const INDEX_KEY = 'analytics.posthogKeys';
let knownKeys: Set<string> | null = null;

function readIndex(): Set<string> {
  if (knownKeys) return knownKeys;
  knownKeys = new Set();
  try {
    const raw = kvStorage.getItem(INDEX_KEY);
    const parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) {
      for (const key of parsed) if (typeof key === 'string') knownKeys.add(key);
    }
  } catch {
    // A broken index only means fewer keys to delete; kvStorage itself never throws.
  }
  return knownKeys;
}

function remember(key: string): void {
  const keys = readIndex();
  if (keys.has(key)) return;
  keys.add(key);
  void kvStorage.setItem(INDEX_KEY, JSON.stringify([...keys]));
}

// `kvStorage` is synchronous (MMKV, or memory), which PostHog's sync storage path expects.
const storage: PostHogCustomStorage = {
  getItem: (key) => kvStorage.getItem(key) as string | null,
  setItem: (key, value) => {
    remember(key);
    void kvStorage.setItem(key, value);
  },
  removeItem: (key) => void kvStorage.removeItem(key),
};

/** Deletes everything PostHog saved: its ID, opt out flag and any unsent events. */
function wipeStorage(): void {
  for (const key of readIndex()) void kvStorage.removeItem(key);
  void kvStorage.removeItem(INDEX_KEY);
  knownKeys = new Set();
}

// ---------------------------------------------------------------------------
// The client

function fail(action: string, error: unknown): void {
  if (reported) return;
  reported = true;
  reportError(error, { area: 'analytics', action });
}

function guarded(action: string, run: () => unknown): void {
  try {
    const result = run();
    if (result instanceof Promise) result.catch((error: unknown) => fail(action, error));
  } catch (error) {
    fail(action, error);
  }
}

export const clientOptions: Omit<PostHogOptions, 'customStorage'> = {
  host: POSTHOG_HOST,
  // Belt and braces: even a client created by mistake sends nothing until `optIn()`.
  defaultOptIn: false,
  captureAppLifecycleEvents: true,
  enableSessionReplay: false,
  // Anonymous events only: no person profiles (the app never calls identify or alias).
  personProfiles: 'identified_only',
  // No feature flags or surveys: nothing to fetch, and no ID goes out with a flags request.
  preloadFeatureFlags: false,
  disableRemoteFeatureFlags: true,
  disableSurveys: true,
  sendFeatureFlagEvent: false,
  // Sentry is the crash tool; PostHog captures no errors.
  errorTracking: { autocapture: false },
  capturePushNotificationSubscriptions: false,
  capturePushNotificationOpened: false,
};

type Sdk = typeof import('posthog-react-native');

/**
 * Loads the SDK lazily, so a build missing its native peers (an older dev client) fails inside
 * the caller's try, never at import.
 */
function loadSdk(): Sdk {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy on purpose, see above.
  return require('posthog-react-native') as Sdk;
}

/** The client, created on first need once analytics is allowed. `null` when off or failed. */
function ensureClient(): PostHog | null {
  if (client) return client;
  if (reported || !config.key || !config.sending || !isAnalyticsAllowed()) return null;
  try {
    // Touch autocapture and screen capture need `PostHogProvider`, which the app never mounts,
    // so they stay off.
    const { PostHog: Client } = loadSdk();
    const created = new Client(config.key, { ...clientOptions, customStorage: storage });
    client = created;
    guarded('register', () => created.register({ engine_version: ENGINE_VERSION }));
    return created;
  } catch (error) {
    fail('init', error);
    return null;
  }
}

function devLog(name: string, props?: object): void {
  console.log(`[analytics] ${name}`, props ?? {});
}

// ---------------------------------------------------------------------------
// The public surface (AC-6)

/** Runs once at launch: creates the client and opts it in only when analytics is allowed. */
export function initAnalytics(): void {
  if (!isAnalyticsAllowed()) return;
  const created = ensureClient();
  if (created) guarded('optIn', () => created.optIn());
}

/** Sends one catalogue event when allowed and keyed. Never throws. */
export function track(event: AnalyticsEvent): void {
  if (reported || !isAnalyticsAllowed()) return;
  const props = 'props' in event ? event.props : undefined;
  if (!config.sending) {
    devLog(event.name, props);
    return;
  }
  const c = ensureClient();
  if (!c) return;
  guarded('capture', () => c.capture(event.name, props ? { ...props } : undefined));
}

/** Sends a `$screen` event when allowed and keyed. Never throws. */
export function screen(name: ScreenName): void {
  if (reported || !isAnalyticsAllowed()) return;
  if (!config.sending) {
    devLog('$screen', { $screen_name: name });
    return;
  }
  const c = ensureClient();
  if (!c) return;
  guarded('screen', () => c.screen(name));
}

async function applyConsent(granted: boolean): Promise<void> {
  if (granted) {
    if (!isAnalyticsAllowed()) return;
    const c = ensureClient();
    if (c) await c.optIn();
    // The retention starting point (AC-2): the SDK was opted out at launch, so this session's
    // lifecycle events were never captured.
    track({ name: 'analytics_enabled' });
    return;
  }
  if (client) {
    const c = client;
    await c.optOut();
    // `reset()` keeps the event queue on purpose (SDK 5.0.2), so empty it first: nothing
    // captured before a "no" is ever sent after a later yes.
    const { PostHogPersistedProperty } = loadSdk();
    c.setPersistedProperty(PostHogPersistedProperty.Queue, []);
    // A fresh, unlinked ID for any later yes.
    c.reset();
  } else {
    wipeStorage();
  }
}

/**
 * Applies the answer already written to the privacy record: `optIn()` for a yes, or `optOut()`,
 * an emptied queue and `reset()` for a no. Serialized; resolves when applied; never rejects.
 */
export function setAnalyticsConsent(granted: boolean): Promise<void> {
  chain = chain
    .then(() => applyConsent(granted))
    .catch((error: unknown) => fail(granted ? 'optIn' : 'optOut', error));
  return chain;
}

/** Resolves once every consent change asked for so far has been applied. Never rejects. */
export function consentSettled(): Promise<void> {
  return chain;
}

/** Writes the answer to the privacy record (AC-2, AC-4), then applies it. Never rejects. */
export function answerAnalytics(granted: boolean): Promise<void> {
  try {
    privacyStore.getState().answerAnalytics(granted, CONSENT_VERSION, Date.now());
  } catch (error) {
    fail('answer', error);
  }
  return setAnalyticsConsent(granted);
}

/** PostHog's random anonymous ID, or `null` when analytics is off, not sending or failed. */
export function analyticsId(): string | null {
  if (reported || !isAnalyticsAllowed()) return null;
  const c = ensureClient();
  if (!c) return null;
  try {
    const id = c.getDistinctId();
    return typeof id === 'string' && id.length > 0 ? id : null;
  } catch (error) {
    fail('id', error);
    return null;
  }
}

/** Test only: forget the client and the failure flag, and set the key and sending mode. */
export function resetAnalyticsForTests(next?: Partial<Config>): void {
  client = null;
  reported = false;
  chain = Promise.resolve();
  knownKeys = null;
  config = { ...readConfig(), ...next };
}

/** Test only: the live client, so a test can flush it. */
export function clientForTests(): PostHog | null {
  return client;
}
