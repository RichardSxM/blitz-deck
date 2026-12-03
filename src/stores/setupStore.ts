// The setup store (spec 0006, Data model sketch): the home screen's Rivals and Difficulty
// choices. Memory only: kept while the app runs, back to the defaults on a cold launch
// (AC-5). Settings (#15) adds persistence later on this same store.

import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

import type { Difficulty } from '@/bots/types';

export type { Difficulty };

/** How many bot seats the table gets. Seats sent to `/match` are always `rivals + 1`. */
export type Rivals = 1 | 2 | 3;

export interface SetupValues {
  rivals: Rivals;
  difficulty: Difficulty;
}

export interface SetupState extends SetupValues {
  setRivals: (rivals: Rivals) => void;
  setDifficulty: (difficulty: Difficulty) => void;
}

/** Cold launch defaults (AC-2). Tests reset with `setupStore.setState(initialSetupState)`. */
export const initialSetupState: SetupValues = { rivals: 3, difficulty: 'normal' };

/** The one setup store. The chips are its only writers. */
export const setupStore = createStore<SetupState>((set) => ({
  ...initialSetupState,
  setRivals: (rivals) => set({ rivals }),
  setDifficulty: (difficulty) => set({ difficulty }),
}));

export function useSetupStore<T>(selector: (state: SetupState) => T): T {
  return useStore(setupStore, selector);
}
