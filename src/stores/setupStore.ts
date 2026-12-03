// The setup store (spec 0006, Data model sketch; spec 0007, AC-4; spec 0008, AC-9): the home
// screen's Mode, Rivals, Difficulty and Character choices. Memory only: kept while the app
// runs, back to the defaults on a cold launch (AC-5). Settings (#15) adds persistence later.

import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

import type { Difficulty } from '@/bots/types';
import type { CharacterPick, MatchMode } from '@/match/params';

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

/** Cold launch defaults (AC-2). Tests reset with `setupStore.setState(initialSetupState)`. */
export const initialSetupState: SetupValues = {
  mode: 'blitz',
  rivals: 3,
  difficulty: 'normal',
  character: 'random',
};

/** The one setup store. The chips are its only writers. */
export const setupStore = createStore<SetupState>((set) => ({
  ...initialSetupState,
  setMode: (mode) => set({ mode }),
  setRivals: (rivals) => set({ rivals }),
  setDifficulty: (difficulty) => set({ difficulty }),
  setCharacter: (character) => set({ character }),
}));

export function useSetupStore<T>(selector: (state: SetupState) => T): T {
  return useStore(setupStore, selector);
}
