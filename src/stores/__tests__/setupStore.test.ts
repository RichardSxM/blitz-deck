// Spec 0006, AC-2 and AC-5 (and spec 0007, AC-4): the setup store starts at Blitz, Rivals 3
// and Normal, the setters change one field each, and a reset brings the defaults back.
// Spec 0014 AC-8: it saves under `setup.last` on every change, survives a restart, and a broken
// field falls back to its own default alone.
import * as fc from 'fast-check';

import { CHARACTER_IDS } from '@/engine';

import {
  initialSetupState,
  resetSetupForTests,
  sanitizeSetup,
  SETUP_KEY,
  setupStore,
} from '../setupStore';

type Persist = typeof import('../persist');
type Setup = typeof import('../setupStore');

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

/** Fresh modules (a cold launch), with the storage pointed at `kv` before the store hydrates. */
function load(kv: ReturnType<typeof fakeKv>) {
  let setup!: Setup;
  jest.isolateModules(() => {
    jest.requireActual<Persist>('../persist').setKeyValueForTests(kv);
    setup = jest.requireActual<Setup>('../setupStore');
  });
  return setup;
}

function record(state: unknown, version = 1): Record<string, string> {
  return { [SETUP_KEY]: JSON.stringify({ state, version }) };
}

function values(store: Setup['setupStore']) {
  const { mode, rivals, difficulty, character } = store.getState();
  return { mode, rivals, difficulty, character };
}

beforeEach(() => resetSetupForTests());

describe('setupStore', () => {
  it('starts at Blitz, 3 rivals and Normal', () => {
    const { mode, rivals, difficulty } = setupStore.getState();
    expect(mode).toBe('blitz');
    expect(rivals).toBe(3);
    expect(difficulty).toBe('normal');
  });

  it('sets the mode without touching the other rows', () => {
    setupStore.getState().setMode('classic');
    expect(setupStore.getState()).toMatchObject({
      mode: 'classic',
      rivals: 3,
      difficulty: 'normal',
    });
  });

  it('sets rivals without touching difficulty, and the other way round', () => {
    setupStore.getState().setRivals(1);
    expect(setupStore.getState()).toMatchObject({ rivals: 1, difficulty: 'normal' });

    setupStore.getState().setDifficulty('hard');
    expect(setupStore.getState()).toMatchObject({ rivals: 1, difficulty: 'hard' });
  });

  it('starts with a random character (spec 0008, AC-9)', () => {
    expect(setupStore.getState().character).toBe('random');
  });

  it('sets the character without touching the other rows (spec 0008, AC-9)', () => {
    setupStore.getState().setCharacter('ember');
    expect(setupStore.getState()).toMatchObject({
      mode: 'blitz',
      rivals: 3,
      difficulty: 'normal',
      character: 'ember',
    });

    setupStore.getState().setCharacter('random');
    expect(setupStore.getState().character).toBe('random');
  });

  it('forgets the character pick on a test reset (spec 0008, AC-9)', () => {
    setupStore.getState().setCharacter('aegis');
    resetSetupForTests();
    expect(setupStore.getState().character).toBe('random');
  });

  it('keeps its setters after a test reset', () => {
    setupStore.getState().setRivals(2);
    resetSetupForTests();

    expect(setupStore.getState()).toMatchObject(initialSetupState);
    setupStore.getState().setDifficulty('easy');
    expect(setupStore.getState().difficulty).toBe('easy');
  });
});

describe('sanitizeSetup (spec 0014 AC-8)', () => {
  it('keeps a fully valid record', () => {
    const valid = { mode: 'classic', rivals: 1, difficulty: 'hard', character: 'glitch' } as const;
    expect(sanitizeSetup(valid)).toEqual(valid);
  });

  it.each([undefined, null, 7, 'blitz', []])('gives the defaults for %p', (stored) => {
    expect(sanitizeSetup(stored)).toEqual(initialSetupState);
  });

  it('defaults each broken field alone', () => {
    expect(sanitizeSetup({ rivals: 7, mode: 'classic' })).toEqual({
      ...initialSetupState,
      mode: 'classic',
    });
    expect(
      sanitizeSetup({ mode: 'turbo', rivals: 2, difficulty: 'insane', character: 'nova' }),
    ).toEqual({ ...initialSetupState, rivals: 2 });
  });

  it('always returns a valid setup, whatever it is given', () => {
    const picks = ['random', ...CHARACTER_IDS];
    fc.assert(
      fc.property(fc.anything(), (stored) => {
        const out = sanitizeSetup(stored);
        expect(['classic', 'blitz']).toContain(out.mode);
        expect([1, 2, 3]).toContain(out.rivals);
        expect(['easy', 'normal', 'hard']).toContain(out.difficulty);
        expect(picks).toContain(out.character);
        expect(Object.keys(out).sort()).toEqual(['character', 'difficulty', 'mode', 'rivals']);
      }),
    );
  });
});

describe('the saved setup (spec 0014 AC-8)', () => {
  it('gives the defaults on a first launch', () => {
    expect(values(load(fakeKv()).setupStore)).toEqual(initialSetupState);
  });

  it('saves the four fields under setup.last, version 1, on every change', () => {
    const kv = fakeKv();
    const { setupStore: store } = load(kv);

    store.getState().setRivals(1);
    expect(JSON.parse(kv.map.get(SETUP_KEY) ?? 'null')).toEqual({
      state: { ...initialSetupState, rivals: 1 },
      version: 1,
    });

    store.getState().setCharacter('frostbyte');
    expect(JSON.parse(kv.map.get(SETUP_KEY) ?? 'null').state.character).toBe('frostbyte');
  });

  it('survives a restart, already hydrated when the store is created', () => {
    const kv = fakeKv();
    const first = load(kv).setupStore;
    first.getState().setMode('classic');
    first.getState().setRivals(2);
    first.getState().setDifficulty('hard');
    first.getState().setCharacter('aegis');

    const second = load(kv).setupStore;
    expect(values(second)).toEqual({
      mode: 'classic',
      rivals: 2,
      difficulty: 'hard',
      character: 'aegis',
    });
    expect(typeof second.getState().setMode).toBe('function');
  });

  it('keeps a saved random as random', () => {
    const { setupStore: store } = load(fakeKv(record({ ...initialSetupState, rivals: 1 })));
    expect(store.getState().character).toBe('random');
  });

  it('defaults only the broken field of a saved record', () => {
    const { setupStore: store } = load(fakeKv(record({ rivals: 7, mode: 'classic' })));
    expect(values(store)).toEqual({ ...initialSetupState, mode: 'classic', rivals: 3 });
  });

  it('migrates an older version, keeping what is valid', () => {
    const kv = fakeKv(record({ mode: 'classic', difficulty: 'nope', character: 'ember' }, 0));
    expect(values(load(kv).setupStore)).toEqual({
      ...initialSetupState,
      mode: 'classic',
      character: 'ember',
    });
  });

  it('gives the defaults for a record that does not parse', () => {
    const kv = fakeKv({ [SETUP_KEY]: '{not json' });
    expect(values(load(kv).setupStore)).toEqual(initialSetupState);
  });
});
