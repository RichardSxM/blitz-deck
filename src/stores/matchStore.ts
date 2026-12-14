// The match store (spec 0004, Data model sketch): seat 0's view and the table's controls,
// written only by the match runner, at move speed, except `claimBonus` (spec 0018 AC-6). Per
// frame motion never lives here.

import { useStore } from 'zustand';
import { createStore, type StoreApi } from 'zustand/vanilla';

import type { Difficulty } from '@/bots/types';
import type { CardId, LegalPlays, MatchEndReason, PlayerView, Seat } from '@/engine';
import type { ChainMap } from '@/match/chainMap';
import type { MatchMode } from '@/match/params';

import type { AwardResult } from './profileStore';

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
  /** Your winning slams, from `matchOver` stats (spec 0009, AC-17). Null in Classic. */
  slams: number | null;
  /** Your turn timeouts, from `matchOver` stats (spec 0010, AC-14). Null in Classic. */
  timeouts: number | null;
  /** Bomb blasts you took, from `matchOver` stats (spec 0011, AC-15). Null in Classic. */
  blasts: number | null;
  matchTimeMs: number;
  turnCount: number;
  reason: MatchEndReason;
  youWon: boolean;
  /**
   * Spec 0015 AC-8: what this match earned, set by the runner in the same batch as the result.
   * Null for a drill, or when the runner has no profile (tests).
   */
  award: AwardResult | null;
  /**
   * Spec 0018 AC-6: the reward ad was used on this result. False from the runner; set only by
   * `claimBonus`.
   */
  bonusClaimed: boolean;
}

/** Your part in a slam window (spec 0009, State transitions). */
export type SlamMine = 'none' | 'claimed' | 'won' | 'late';

/**
 * The last slam window you saw (spec 0009, AC-12 to AC-14), set when it opens and kept after it
 * closes so its outcome can show; replaced when the next one opens. `open` is true from
 * `slamWindowOpened` to `slamWindowClosed`. `late` also covers a held move that beat your claim.
 */
export interface SlamCue {
  target: CardId;
  opensAt: number;
  closesAt: number;
  /** Your twin of `target` when the window opened, else null. Only ever your own hand. */
  twin: CardId | null;
  open: boolean;
  mine: SlamMine;
  /** Your winning claim's `at` minus `opensAt` (AC-17). */
  reactMs: number | null;
}

/** Your move waiting for a window to close (spec 0009, AC-15). */
export type HeldCue = { kind: 'card'; cardId: CardId } | { kind: 'draw' } | null;

/**
 * The runner's active match clock (spec 0009, AC-12), so the ring can turn active match times
 * into frame times on the UI thread. Changes only at start, calibration, pause and resume.
 * UI thread time = active time + `originMs` + `pausedTotalMs` − `offsetMs`.
 */
export interface MatchClock {
  originMs: number;
  pausedTotalMs: number;
  /** Set while paused: the ring freezes at this JS wall time. */
  pausedAtMs: number | null;
  /** JS wall time minus UI thread time, from the calibration at match start (AC-5). */
  offsetMs: number;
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
  /** Spec 0009: the slam window cue and your outcome. Null before the first window. */
  slam: SlamCue | null;
  /** Spec 0009 AC-15: your queued move during a window. */
  held: HeldCue;
  clock: MatchClock | null;
  /**
   * Spec 0011 AC-13: "Bomb, 5 seconds" was said (or skipped) for this hold of yours. Cleared by
   * the runner whenever the holder stops being you; set by the warning, or by a hold that
   * starts at `BOMB_DIGITS_MS` or less.
   */
  bombWarned: boolean;
  /**
   * Spec 0013 AC-3a: the runner is held (a tutorial line is showing). Active time is frozen and
   * `clock.pausedAtMs` carries the hold's start, but input stays live and nothing else changes.
   */
  onHold: boolean;
  /**
   * Spec 0013 AC-3: this session's clocks are relaxed for a screen reader (spec 0010 AC-7), so
   * the tutorial director reads the same answer the runner used.
   */
  relaxedClock: boolean;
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
  slam: null,
  held: null,
  clock: null,
  bombWarned: false,
  onHold: false,
  relaxedClock: false,
};

export type MatchStoreApi = StoreApi<MatchStoreState>;

/** A fresh store. The app uses the one instance below; tests make their own. */
export function createMatchStore(): MatchStoreApi {
  return createStore<MatchStoreState>(() => ({ ...initialMatchState }));
}

/** The one match store the `/match` screen's runner writes. */
export const matchStore = createMatchStore();

/**
 * Spec 0018 AC-6: the reward ad's combined award. The one write to the match store that does
 * not come from the runner. No result, or a bonus already claimed: no write.
 */
export function claimBonus(award: AwardResult, store: MatchStoreApi = matchStore): void {
  const result = store.getState().result;
  if (!result || result.bonusClaimed) return;
  store.setState({ result: { ...result, award, bonusClaimed: true } });
}

/** Reads a slice of the match store. `render/` and `ui/` only read; the runner writes. */
export function useMatchStore<T>(selector: (state: MatchStoreState) => T): T {
  return useStore(matchStore, selector);
}
