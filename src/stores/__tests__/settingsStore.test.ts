// Spec 0012 AC-1: the audio prefs, saved under `prefs.audio`, with defaults for anything missing
// and a memory fallback where MMKV is not there (Expo Go).

type Persist = typeof import('../persist');
type Settings = typeof import('../settingsStore');

/** A fake MMKV holding the given raw records. */
function fakeKv(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getString: (key: string) => map.get(key),
    set: (key: string, value: string) => void map.set(key, value),
    remove: (key: string) => map.delete(key),
  };
}

/** Fresh modules, with the storage pointed at `kv` before the store hydrates. */
function load(kv: ReturnType<typeof fakeKv>) {
  let settings!: Settings;
  jest.isolateModules(() => {
    const persist = jest.requireActual<Persist>('../persist');
    persist.setKeyValueForTests(kv);
    settings = jest.requireActual<Settings>('../settingsStore');
  });
  return settings;
}

describe('the audio prefs store', () => {
  it('starts with everything on', () => {
    const { settingsStore } = load(fakeKv());
    const { soundOn, musicOn, hapticsOn } = settingsStore.getState();
    expect({ soundOn, musicOn, hapticsOn }).toEqual({
      soundOn: true,
      musicOn: true,
      hapticsOn: true,
    });
  });

  it('saves a toggle under prefs.audio with version 1', () => {
    const kv = fakeKv();
    const { settingsStore } = load(kv);
    settingsStore.getState().setMusicOn(false);
    const saved = JSON.parse(kv.map.get('prefs.audio') ?? 'null');
    expect(saved).toEqual({
      state: { soundOn: true, musicOn: false, hapticsOn: true },
      version: 1,
    });
  });

  it('survives a restart', () => {
    const kv = fakeKv();
    load(kv).settingsStore.getState().setHapticsOn(false);
    expect(load(kv).settingsStore.getState().hapticsOn).toBe(false);
  });

  it('defaults a missing field', () => {
    const kv = fakeKv({
      'prefs.audio': JSON.stringify({ state: { soundOn: false, musicOn: false }, version: 1 }),
    });
    const state = load(kv).settingsStore.getState();
    expect([state.soundOn, state.musicOn, state.hapticsOn]).toEqual([false, false, true]);
  });

  it('defaults a broken field', () => {
    const kv = fakeKv({
      'prefs.audio': JSON.stringify({ state: { soundOn: 'yes', musicOn: false }, version: 1 }),
    });
    const state = load(kv).settingsStore.getState();
    expect([state.soundOn, state.musicOn, state.hapticsOn]).toEqual([true, false, true]);
  });

  it('migrates an older version, keeping what is valid', () => {
    const kv = fakeKv({
      'prefs.audio': JSON.stringify({ state: { musicOn: false }, version: 0 }),
    });
    const state = load(kv).settingsStore.getState();
    expect([state.soundOn, state.musicOn, state.hapticsOn]).toEqual([true, false, true]);
  });
});

describe('the storage adapter', () => {
  afterEach(() => jest.dontMock('react-native-mmkv'));

  it('falls back to memory without an error when MMKV is missing', () => {
    jest.doMock('react-native-mmkv', () => {
      throw new Error('NitroModules are not available');
    });
    let persist!: Persist;
    jest.isolateModules(() => {
      persist = jest.requireActual<Persist>('../persist');
    });
    expect(() => persist.kvStorage.setItem('k', 'v')).not.toThrow();
    expect(persist.kvStorage.getItem('k')).toBe('v');
    expect(persist.persistBackend()).toBe('memory');
  });

  it('uses MMKV when it loads', () => {
    const kv = fakeKv();
    jest.doMock('react-native-mmkv', () => ({ createMMKV: () => kv }));
    let persist!: Persist;
    jest.isolateModules(() => {
      persist = jest.requireActual<Persist>('../persist');
    });
    persist.kvStorage.setItem('k', 'v');
    expect(kv.map.get('k')).toBe('v');
    expect(persist.persistBackend()).toBe('mmkv');
  });
});
