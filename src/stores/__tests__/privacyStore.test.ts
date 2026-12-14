// Spec 0017, Data model sketch: the privacy record, saved under `privacy`, sanitized field by
// field on load (AC-3's corrupt record case), with the answer transitions of AC-2 and AC-4.

type Persist = typeof import('../persist');
type Privacy = typeof import('../privacyStore');

function fakeKv(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getString: (key: string) => map.get(key),
    set: (key: string, value: string) => void map.set(key, value),
    remove: (key: string) => map.delete(key),
  };
}

function load(kv: ReturnType<typeof fakeKv>) {
  let privacy!: Privacy;
  jest.isolateModules(() => {
    const persist = jest.requireActual<Persist>('../persist');
    persist.setKeyValueForTests(kv);
    privacy = jest.requireActual<Privacy>('../privacyStore');
  });
  return privacy;
}

const record = (state: Privacy['privacyStore']) => {
  const { analytics, consentVersion, answeredAt, crashReports } = state.getState();
  return { analytics, consentVersion, answeredAt, crashReports };
};

describe('the privacy record', () => {
  it('starts unanswered with crash reports on', () => {
    expect(record(load(fakeKv()).privacyStore)).toEqual({
      analytics: 'unanswered',
      consentVersion: null,
      answeredAt: null,
      crashReports: true,
    });
  });

  it('saves an answer under privacy with version 1, and survives a restart', () => {
    const kv = fakeKv();
    load(kv).privacyStore.getState().answerAnalytics(true, 1, 1_700_000_000_000);
    expect(JSON.parse(kv.map.get('privacy') ?? 'null')).toEqual({
      state: {
        analytics: 'granted',
        consentVersion: 1,
        answeredAt: 1_700_000_000_000,
        crashReports: true,
      },
      version: 1,
    });
    expect(record(load(kv).privacyStore).analytics).toBe('granted');
  });

  it('moves between granted and denied, stamping each answer', () => {
    const { privacyStore } = load(fakeKv());
    privacyStore.getState().answerAnalytics(false, 1, 10);
    expect(record(privacyStore)).toMatchObject({ analytics: 'denied', answeredAt: 10 });
    privacyStore.getState().answerAnalytics(true, 1, 20);
    expect(record(privacyStore)).toMatchObject({ analytics: 'granted', answeredAt: 20 });
  });

  it('keeps the crash switch apart from the analytics answer', () => {
    const { privacyStore } = load(fakeKv());
    privacyStore.getState().setCrashReports(false);
    expect(record(privacyStore)).toMatchObject({ analytics: 'unanswered', crashReports: false });
  });

  it('sanitizes a corrupt record to the defaults, so the card shows again', () => {
    const kv = fakeKv({
      privacy: JSON.stringify({
        state: { analytics: 'maybe', consentVersion: 'one', answeredAt: -5, crashReports: 'no' },
        version: 1,
      }),
    });
    expect(record(load(kv).privacyStore)).toEqual({
      analytics: 'unanswered',
      consentVersion: null,
      answeredAt: null,
      crashReports: true,
    });
  });

  it('clears the version and time while unanswered', () => {
    const kv = fakeKv({
      privacy: JSON.stringify({
        state: { analytics: 'unanswered', consentVersion: 3, answeredAt: 99, crashReports: false },
        version: 1,
      }),
    });
    expect(record(load(kv).privacyStore)).toEqual({
      analytics: 'unanswered',
      consentVersion: null,
      answeredAt: null,
      crashReports: false,
    });
  });

  it('keeps the valid fields of a record from another version', () => {
    const kv = fakeKv({
      privacy: JSON.stringify({
        state: { analytics: 'denied', consentVersion: 1.5, answeredAt: 42 },
        version: 0,
      }),
    });
    expect(record(load(kv).privacyStore)).toEqual({
      analytics: 'denied',
      consentVersion: null,
      answeredAt: 42,
      crashReports: true,
    });
  });

  it('reads garbage that is not JSON as the defaults', () => {
    const kv = fakeKv({ privacy: '{not json' });
    expect(record(load(kv).privacyStore).analytics).toBe('unanswered');
  });
});
