// Spec 0017 AC-5: crash reports are on by default, with an off switch. Off at launch, Sentry never
// starts; while running, the `beforeSend` gate drops events whenever the switch is off; turning it
// on again starts Sentry once if it never started. The helpers stay safe with Sentry off.

type SentryModule = typeof import('../sentry');
type PrivacyModule = typeof import('@/stores/privacyStore');
type PersistModule = typeof import('@/stores/persist');

interface Loaded {
  sentry: SentryModule;
  privacy: PrivacyModule;
  init: jest.Mock;
}

/** Fresh modules for a preview build (Sentry enabled), with the crash switch saved as given. */
function load(crashReports?: boolean): Loaded {
  // A fresh registry that stays in place, so the lazy `require` inside sentry.ts finds the same
  // store instance (isolateModules would hand it a different one).
  jest.resetModules();
  jest.doMock('expo-constants', () => ({
    __esModule: true,
    default: {
      expoConfig: {
        extra: { sentryDsn: 'https://key@example.ingest.sentry.io/1', appVariant: 'preview' },
      },
    },
  }));
  const map = new Map<string, string>();
  if (crashReports !== undefined) {
    map.set('privacy', JSON.stringify({ state: { crashReports }, version: 1 }));
  }
  const persist = jest.requireActual<PersistModule>('@/stores/persist');
  persist.setKeyValueForTests({
    getString: (k) => map.get(k),
    set: (k, v) => void map.set(k, v),
    remove: (k) => map.delete(k),
  });
  const sentry = jest.requireActual<SentryModule>('../sentry');
  const privacy = jest.requireActual<PrivacyModule>('@/stores/privacyStore');
  const Sentry = jest.requireMock<{ init: jest.Mock }>('@sentry/react-native');
  Sentry.init.mockClear();
  return { sentry, privacy, init: Sentry.init };
}

afterEach(() => jest.restoreAllMocks());

describe('the crash report switch', () => {
  it('starts Sentry at launch by default, with the gate as beforeSend', () => {
    const { sentry, init } = load();
    sentry.initSentry();
    expect(init).toHaveBeenCalledTimes(1);
    expect(init.mock.calls[0]?.[0]).toMatchObject({
      beforeSend: sentry.crashGate,
      sendDefaultPii: false,
    });
  });

  it('never starts Sentry when the switch was off at launch', () => {
    const { sentry, init } = load(false);
    sentry.initSentry();
    expect(init).not.toHaveBeenCalled();
  });

  it('turning it on later starts Sentry once', () => {
    const { sentry, init, privacy } = load(false);
    sentry.initSentry();
    sentry.setCrashReportsEnabled(true);
    sentry.setCrashReportsEnabled(false);
    sentry.setCrashReportsEnabled(true);
    expect(init).toHaveBeenCalledTimes(1);
    expect(privacy.privacyStore.getState().crashReports).toBe(true);
  });

  it('drops events while off, and lets the next one through when on again, with no second init', () => {
    const { sentry, init } = load();
    sentry.initSentry();
    const event = { message: 'boom' };
    expect(sentry.crashGate(event)).toBe(event);
    sentry.setCrashReportsEnabled(false);
    expect(sentry.crashGate(event)).toBeNull();
    sentry.setCrashReportsEnabled(true);
    expect(sentry.crashGate(event)).toBe(event);
    expect(init).toHaveBeenCalledTimes(1);
  });

  it('keeps the helpers safe to call with it off', () => {
    const { sentry } = load(false);
    sentry.initSentry();
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(() => {
      sentry.reportError(new Error('x'), { area: 'test' });
      sentry.addBreadcrumb('test', 'crumb');
      sentry.captureWarning('warn');
    }).not.toThrow();
  });

  it('loads with no import cycle error', () => {
    expect(() => load()).not.toThrow();
  });
});
