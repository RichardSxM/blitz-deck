// The setup store (spec 0006, Data model sketch; spec 0007, AC-4; spec 0008, AC-9): the home
// screen's Mode, Rivals, Difficulty and Character choices. Spec 0014 AC-8: saved under the MMKV
// key `setup.last` on every change, so Home reopens on the last setup. MMKV is synchronous, so
// the store hydrates at creation and Home's first frame already shows it. In Expo Go (memory
// storage) it resets on reload.

import { useStore } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { createStore } from 'zustand/vanilla';

import type { Difficulty } from '@/bots/types';
import { isCharacterPick, isMatchMode, type CharacterPick, type MatchMode } from '@/match/params';

import { kvStorage, setKeyValueForTests } from './persist';

export type { CharacterPick, Difficulty, MatchMode };

/** How many bot seats the table gets. Seats sent to `/match` are always `rivals + 1`. */
export type Rivals = 1 | 2 | 3;

export interface SetupValues {
  mode: MatchMode;
  rivals: Rivals;
  difficulty: Difficulty;
  /** Spec 0008 AC-9: your character pick, `random` on a cold launch. */
  character: CharacterPick;
}

export interface SetupState extends SetupValues {
  setMode: (mode: MatchMode) => void;
  setRivals: (rivals: Rivals) => void;
  setDifficulty: (difficulty: Difficulty) => void;
  setCharacter: (character: CharacterPick) => void;
}

/** First launch defaults (AC-2). Tests reset with `resetSetupForTests()`. */
export const initialSetupState: SetupValues = {
  mode: 'blitz',
  rivals: 3,
  difficulty: 'normal',
  character: 'random',
};

export const SETUP_KEY = 'setup.last';
export const SETUP_VERSION = 1;

function isRivals(value: unknown): value is Rivals {
  return value === 1 || value === 2 || value === 3;
}

function isDifficultyValue(value: unknown): value is Difficulty {
  return value === 'easy' || value === 'normal' || value === 'hard';
}

/**
 * Spec 0014 AC-8: keeps each valid field of a stored record; any other field falls back to its
 * own default alone, so a mode or character a later release removes never resets the rest.
 */
export function sanitizeSetup(stored: unknown): SetupValues {
  const record = (typeof stored === 'object' && stored !== null ? stored : {}) as Record<
    string,
    unknown
  >;
  const { mode, rivals, difficulty, character } = record;
  return {
    mode: isMatchMode(mode) ? mode : initialSetupState.mode,
    rivals: isRivals(rivals) ? rivals : initialSetupState.rivals,
    difficulty: isDifficultyValue(difficulty) ? difficulty : initialSetupState.difficulty,
    character: isCharacterPick(character) ? character : initialSetupState.character,
  };
}

/** The one setup store. The chips, the picker and the tutorial's first match write it. */
export const setupStore = createStore<SetupState>()(
  persist(
    (set) => ({
      ...initialSetupState,
      setMode: (mode) => set({ mode }),
      setRivals: (rivals) => set({ rivals }),
      setDifficulty: (difficulty) => set({ difficulty }),
      setCharacter: (character) => set({ character }),
    }),
    {
      name: SETUP_KEY,
      version: SETUP_VERSION,
      storage: createJSONStorage(() => kvStorage),
      partialize: (s): SetupValues => ({
        mode: s.mode,
        rivals: s.rivals,
        difficulty: s.difficulty,
        character: s.character,
      }),
      // An older version: keep what is valid, default the rest.
      migrate: (persisted) => sanitizeSetup(persisted),
      // Same version but a missing or broken field: default that field alone.
      merge: (persisted, current) =>
        persisted === undefined ? current : { ...current, ...sanitizeSetup(persisted) },
    },
  ),
);

/** Test only: a fresh memory storage and the first launch setup. */
export function resetSetupForTests(): void {
  const map = new Map<string, string>();
  setKeyValueForTests({
    getString: (key) => map.get(key),
    set: (key, value) => void map.set(key, value),
    remove: (key) => map.delete(key),
  });
  setupStore.setState(initialSetupState);
}

export function useSetupStore<T>(selector: (state: SetupState) => T): T {
  return useStore(setupStore, selector);
}
