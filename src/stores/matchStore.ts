// The match store (spec 0004, Data model sketch): seat 0's view and the table's controls,
// written only by the match runner, at move speed. Per frame motion never lives here.

import { useStore } from 'zustand';
import { createStore, type StoreApi } from 'zustand/vanilla';

import type { Difficulty } from '@/bots/types';
import type { CardId, LegalPlays, MatchEndReason, PlayerView, Seat } from '@/engine';
import type { ChainMap } from '@/match/chainMap';
import type { MatchMode } from '@/match/params';

export type { ChainMap, Difficulty, MatchMode };

export type MatchStatus = 'dealing' | 'playing' | 'paused' | 'over' | 'error';
export type MatchOverlay = 'none' | 'colorPicker' | 'pause' | 'result' | 'error';

export interface ResultRow {
  seat: Seat;
  name: string;
  place: number;
  cardsLeft: number;
}

export interface ResultSummary {
  rows: ResultRow[];
  you: { cardsPlayed: number; stacksPassed: number; blitzMisses: number };
  /** Your longest play, from `matchOver` stats (spec 0007, AC-17). Null in Classic. */
  longestChain: number | null;
  /** Your fires, from `matchOver` stats (spec 0008, AC-18). Null in Classic. */
  powersFired: number | null;
  matchTimeMs: number;
  turnCount: number;
  reason: MatchEndReason;
  youWon: boolean;
}

/** Who sits in a seat (spec 0005): seat 0 is "You" with no tag, bots carry their style tag. */
export interface SeatMeta {
  name: string;
  tag: string | null;
}

export interface MatchStoreState {
  status: MatchStatus;
  view: PlayerView | null;
  hints: LegalPlays | null;
  /** Index = seat. */
  seatMeta: SeatMeta[];
  /** The table's one difficulty (spec 0005, AC-2). */
  difficulty: Difficulty;
  /** Classic or Blitz (spec 0007, AC-3). The HUD hides the meter in Classic by this. */
  mode: MatchMode;
  /**
   * Your chain map (spec 0007, AC-9): set on each publish with you current in `choose` and
   * chains on, else null. The hand's slide walks it on the UI thread.
   */
  chainMap: ChainMap | null;
  overlay: MatchOverlay;
  pendingPrism: CardId | null;
  blitzArmed: boolean;
  banner: { kind: 'yourTurn'; key: number } | null;
  result: ResultSummary | null;
  /** Dev only: the bots' hands face up (AC-15). Always null in production. */
  peek: CardId[][] | null;
}

export const initialMatchState: MatchStoreState = {
  status: 'dealing',
  view: null,
  hints: null,
  seatMeta: [],
  difficulty: 'normal',
  mode: 'classic',
  chainMap: null,
  overlay: 'none',
  pendingPrism: null,
  blitzArmed: false,
  banner: null,
  result: null,
  peek: null,
};

export type MatchStoreApi = StoreApi<MatchStoreState>;

/** A fresh store. The app uses the one instance below; tests make their own. */
export function createMatchStore(): MatchStoreApi {
  return createStore<MatchStoreState>(() => ({ ...initialMatchState }));
}

/** The one match store the `/match` screen's runner writes. */
export const matchStore = createMatchStore();

/** Reads a slice of the match store. `render/` and `ui/` only read; the runner writes. */
export function useMatchStore<T>(selector: (state: MatchStoreState) => T): T {
  return useStore(matchStore, selector);
}
