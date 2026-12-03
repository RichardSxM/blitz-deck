// Aim mode (spec 0008 AC-12, AC-13, AC-17): the HUD's two step fire, between the meter tap and
// the target tap or confirm. UI state only, never match truth: nothing here reaches the engine
// until the runner's `firePower`. Kept out of the match store so a publish never touches it.
// At most one of slide, accessibility chain, or aim is active at a time (Key invariants).

import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

import type { CardId, PowerId } from '@/engine';

export interface AimState {
  /** The power being aimed, or null when not aiming. */
  power: PowerId | null;
  /** Wildfire's selected cards, in tap order. */
  cards: readonly CardId[];
  /** True while a hand slide is collecting: the meter cannot be tapped then. */
  sliding: boolean;
  start: (power: PowerId) => void;
  /** Toggles a Wildfire card, never past `limit` selected. */
  toggleCard: (card: CardId, limit: number) => void;
  cancel: () => void;
  setSliding: (sliding: boolean) => void;
}

const EMPTY: readonly CardId[] = [];

export const initialAimState = { power: null, cards: EMPTY, sliding: false } as const;

export const aimStore = createStore<AimState>((set, get) => ({
  ...initialAimState,
  start: (power) => {
    if (get().sliding) return;
    set({ power, cards: EMPTY });
  },
  toggleCard: (card, limit) => {
    const { power, cards } = get();
    if (power !== 'wildfire') return;
    if (cards.includes(card)) set({ cards: cards.filter((c) => c !== card) });
    else if (cards.length < limit) set({ cards: [...cards, card] });
  },
  cancel: () => {
    if (get().power !== null) set({ power: null, cards: EMPTY });
  },
  setSliding: (sliding) => {
    if (get().sliding !== sliding) set({ sliding });
  },
}));

export function useAimStore<T>(selector: (state: AimState) => T): T {
  return useStore(aimStore, selector);
}

/** Wildfire's selection limit (spec 0008 AC-13): up to 2, and always leaving 2 in hand. */
export function burnLimit(handSize: number): number {
  return Math.max(0, Math.min(2, handSize - 2));
}
