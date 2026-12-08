// Spec 0017 AC-2, AC-3, AC-6, AC-7, AC-13, AC-14: the analytics service over a mocked PostHog SDK.
// Nothing is created or sent before a yes, a no empties the queue and resets the ID, consent mockCalls
// run in order, and no SDK failure ever throws (it reports once and turns analytics off).

import * as Sentry from '@sentry/react-native';

import { setKeyValueForTests } from '@/stores/persist';
import { defaultPrivacy, privacyStore } from '@/stores/privacyStore';

import {
  analyticsId,
  answerAnalytics,
  clientOptions,
  CONSENT_VERSION,
  initAnalytics,
  isAnalyticsAllowed,
  needsConsent,
  POSTHOG_HOST,
  resetAnalyticsForTests,
  screen,
  setAnalyticsConsent,
  track,
} from '../analytics';

interface FakeClient {
  key: string;
  options: Record<string, unknown>;
  capture: jest.Mock;
  screen: jest.Mock;
  register: jest.Mock;
  optIn: jest.Mock;
  optOut: jest.Mock;
  reset: jest.Mock;
  setPersistedProperty: jest.Mock;
  getDistinctId: jest.Mock;
}

const mockClients: FakeClient[] = [];
const mockCalls: string[] = [];
let mockThrowOnConstruct = false;

jest.mock('posthog-react-native', () => {
  let ids = 0;
  class PostHog {
    key: string;
    options: Record<string, unknown>;
    capture = jest.fn();
    screen = jest.fn(() => Promise.resolve());
    register = jest.fn(() => Promise.resolve());
    optIn = jest.fn(() => {
      mockCalls.push('optIn');
      return Promise.resolve();
    });
    optOut = jest.fn(() => {
      mockCalls.push('optOut');
      return Promise.resolve();
    });
    reset = jest.fn(() => {
      mockCalls.push('reset');
      this.id = `anon-${++ids}`;
    });
    setPersistedProperty = jest.fn((key: string) => mockCalls.push(`set:${key}`));
    id = `anon-${++ids}`;
    getDistinctId = jest.fn(() => this.id);
    constructor(key: string, options: Record<string, unknown>) {
      if (mockThrowOnConstruct) throw new Error('no native module');
      this.key = key;
      this.options = options;
      mockClients.push(this as unknown as FakeClient);
    }
  }
  return { PostHog, PostHogPersistedProperty: { Queue: 'queue' } };
});

const KEY = 'phc_test';
const capture = Sentry.captureException as jest.Mock;

function fakeKv() {
  const map = new Map<string, string>();
  return {
    map,
    getString: (key: string) => map.get(key),
    set: (key: string, value: string) => void map.set(key, value),
    remove: (key: string) => map.delete(key),
  };
}

let kv: ReturnType<typeof fakeKv>;

beforeEach(() => {
  kv = fakeKv();
  setKeyValueForTests(kv);
  privacyStore.setState({ ...defaultPrivacy });
  resetAnalyticsForTests({ key: KEY, sending: true });
  mockClients.length = 0;
  mockCalls.length = 0;
  mockThrowOnConstruct = false;
  capture.mockClear();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

const grant = (version = CONSENT_VERSION) =>
  privacyStore.getState().answerAnalytics(true, version, 1000);

describe('the consent rule (AC-3)', () => {
  it('asks while unanswered, and sends nothing', () => {
    expect(needsConsent()).toBe(true);
    expect(isAnalyticsAllowed()).toBe(false);
  });

  it('never asks again after a no, even an old one', () => {
    privacyStore.getState().answerAnalytics(false, 1, 1000);
    privacyStore.setState({ consentVersion: 0 as unknown as number });
    expect(needsConsent()).toBe(false);
    expect(isAnalyticsAllowed()).toBe(false);
  });

  it('asks again after a yes to an older version, and sends nothing until then', () => {
    privacyStore.setState({ analytics: 'granted', consentVersion: CONSENT_VERSION - 1 });
    expect(needsConsent()).toBe(true);
    expect(isAnalyticsAllowed()).toBe(false);
    initAnalytics();
    track({ name: 'analytics_enabled' });
    expect(mockClients).toHaveLength(0);
  });

  it('allows a yes to the current version', () => {
    grant();
    expect(needsConsent()).toBe(false);
    expect(isAnalyticsAllowed()).toBe(true);
  });
});

describe('the gate (AC-2, AC-6)', () => {
  it('creates no client and captures nothing while unanswered or denied', () => {
    initAnalytics();
    track({ name: 'character_picker_opened' });
    screen('home');
    expect(analyticsId()).toBeNull();
    privacyStore.getState().answerAnalytics(false, CONSENT_VERSION, 1000);
    initAnalytics();
    track({ name: 'character_picker_opened' });
    expect(mockClients).toHaveLength(0);
  });

  it('stays silent with no key, even after a yes', async () => {
    resetAnalyticsForTests({ key: null, sending: true });
    await answerAnalytics(true);
    track({ name: 'character_picker_opened' });
    expect(mockClients).toHaveLength(0);
    expect(analyticsId()).toBeNull();
  });

  it('only logs in a dev build without the send flag', async () => {
    resetAnalyticsForTests({ key: KEY, sending: false });
    await answerAnalytics(true);
    track({ name: 'level_up', props: { level_before: 2, level_after: 3 } });
    expect(mockClients).toHaveLength(0);
    expect(console.log).toHaveBeenCalledWith('[analytics] level_up', {
      level_before: 2,
      level_after: 3,
    });
  });
});

describe('PostHog setup (AC-7)', () => {
  it('uses the EU host, opt out by default, no replay, no flags and kvStorage', async () => {
    await answerAnalytics(true);
    const [client] = mockClients;
    expect(client?.key).toBe(KEY);
    expect(client?.options).toMatchObject({
      host: POSTHOG_HOST,
      defaultOptIn: false,
      captureAppLifecycleEvents: true,
      enableSessionReplay: false,
      personProfiles: 'identified_only',
      preloadFeatureFlags: false,
      disableRemoteFeatureFlags: true,
    });
    expect(client?.options.customStorage).toBeDefined();
    expect(clientOptions.host).toBe('https://eu.i.posthog.com');
  });

  it('registers engine_version on every event', async () => {
    await answerAnalytics(true);
    expect(mockClients[0]?.register).toHaveBeenCalledWith({ engine_version: expect.any(Number) });
  });

  it('opts in at launch when already allowed', () => {
    grant();
    initAnalytics();
    expect(mockClients).toHaveLength(1);
    expect(mockCalls).toEqual(['optIn']);
  });

  it('saves PostHog state through kvStorage and lists its keys', async () => {
    await answerAnalytics(true);
    const storage = mockClients[0]?.options.customStorage as {
      setItem(k: string, v: string): void;
      getItem(k: string): string | null;
    };
    storage.setItem('.posthog-rn-x.json', '{"queue":[]}');
    expect(storage.getItem('.posthog-rn-x.json')).toBe('{"queue":[]}');
    expect(JSON.parse(kv.map.get('analytics.posthogKeys') ?? '[]')).toEqual(['.posthog-rn-x.json']);
  });
});

describe('answers (AC-2)', () => {
  it('a yes writes the record, opts in, then sends analytics_enabled', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
    await answerAnalytics(true);
    expect(privacyStore.getState()).toMatchObject({
      analytics: 'granted',
      consentVersion: CONSENT_VERSION,
      answeredAt: 1_765_000_000_000,
    });
    expect(mockCalls).toEqual(['optIn']);
    expect(mockClients[0]?.capture).toHaveBeenCalledWith('analytics_enabled', undefined);
  });

  it('a no writes the record and sends nothing', async () => {
    await answerAnalytics(false);
    expect(privacyStore.getState()).toMatchObject({
      analytics: 'denied',
      consentVersion: CONSENT_VERSION,
    });
    expect(mockClients).toHaveLength(0);
  });

  it('sends catalogue events with their props, and screens by name', async () => {
    await answerAnalytics(true);
    track({ name: 'setting_changed', props: { setting: 'music', value: false } });
    screen('profile');
    expect(mockClients[0]?.capture).toHaveBeenLastCalledWith('setting_changed', {
      setting: 'music',
      value: false,
    });
    expect(mockClients[0]?.screen).toHaveBeenCalledWith('profile');
  });
});

describe('opting out (AC-13)', () => {
  it('opts out, empties the queue, then resets the ID', async () => {
    await answerAnalytics(true);
    const before = analyticsId();
    mockCalls.length = 0;
    await answerAnalytics(false);
    expect(mockCalls).toEqual(['optOut', 'set:queue', 'reset']);
    expect(mockClients[0]?.setPersistedProperty).toHaveBeenCalledWith('queue', []);
    expect(analyticsId()).toBeNull();
    await answerAnalytics(true);
    expect(analyticsId()).not.toBe(before);
  });

  it('deletes saved PostHog state when no client is running', async () => {
    kv.map.set('.posthog-rn-x.json', '{"queue":[{"event":"match_started"}]}');
    kv.map.set('analytics.posthogKeys', JSON.stringify(['.posthog-rn-x.json']));
    resetAnalyticsForTests({ key: KEY, sending: true });
    await answerAnalytics(false);
    expect(kv.map.has('.posthog-rn-x.json')).toBe(false);
    expect(kv.map.has('analytics.posthogKeys')).toBe(false);
  });

  it('serializes fast toggling so the last answer wins', async () => {
    await answerAnalytics(true);
    mockCalls.length = 0;
    void answerAnalytics(false);
    void answerAnalytics(true);
    await answerAnalytics(false);
    // The record already holds the last answer when the queued yes runs, so it never opts in.
    expect(mockCalls).toEqual(['optOut', 'set:queue', 'reset', 'optOut', 'set:queue', 'reset']);
    expect(isAnalyticsAllowed()).toBe(false);
  });
});

describe('failures (AC-6, AC-14)', () => {
  it('reports a failed init once, never throws, and stays off', async () => {
    mockThrowOnConstruct = true;
    await expect(answerAnalytics(true)).resolves.toBeUndefined();
    expect(() => track({ name: 'character_picker_opened' })).not.toThrow();
    expect(() => screen('home')).not.toThrow();
    expect(analyticsId()).toBeNull();
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture.mock.calls[0]?.[1]).toEqual({ tags: { area: 'analytics', action: 'init' } });
  });

  it('reports a throwing capture once and sends nothing after it', async () => {
    await answerAnalytics(true);
    mockClients[0]?.capture.mockImplementation(() => {
      throw new Error('capture broke');
    });
    track({ name: 'character_picker_opened' });
    track({ name: 'character_picker_opened' });
    expect(capture).toHaveBeenCalledTimes(1);
    expect(mockClients[0]?.capture).toHaveBeenCalledTimes(2); // analytics_enabled, then the failure
  });

  it('reports a rejected opt in without rejecting', async () => {
    await answerAnalytics(true);
    mockClients[0]?.optIn.mockRejectedValueOnce(new Error('storage'));
    await expect(setAnalyticsConsent(true)).resolves.toBeUndefined();
    expect(capture).toHaveBeenCalledTimes(1);
  });
});
