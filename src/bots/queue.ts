// Queued bot entries going stale (spec 0009 AC-8). The runner and the arena both stamp bot moves
// ahead of time; right before one applies (after due ticks) these checks drop it silently when
// the table moved on, because `apply` would reject it. A dropped entry is never rolled again.

import { slamTwin, view } from '../engine';
import type { MatchState, SeatMove } from '../engine';

/** The kinds of queued bot entry. Queue order at equal `at`: `late`, `slam`, `turn`, seat. */
export type BotEntryKind = 'late' | 'slam' | 'turn';

const KIND_ORDER: Readonly<Record<BotEntryKind, number>> = { late: 0, slam: 1, turn: 2 };

/** Queue order: `at`, then kind (`late`, `slam`, `turn`), then seat. */
export function entryBefore(
  a: { kind: BotEntryKind; move: SeatMove },
  b: { kind: BotEntryKind; move: SeatMove },
): boolean {
  if (a.move.at !== b.move.at) return a.move.at < b.move.at;
  if (a.kind !== b.kind) return KIND_ORDER[a.kind] < KIND_ORDER[b.kind];
  return a.move.seat < b.move.seat;
}

/**
 * A `turn` entry is stale when its seat is no longer current, or the stage no longer takes its
 * move (a slam took the turn, or its held move was dropped and the turn moved on). `turnCount`
 * is the count when the entry was decided: a different count means the turn came round again
 * (a slam in a 2 seat match hands it straight back), and that turn decides afresh.
 */
export function turnEntryStale(state: MatchState, move: SeatMove, turnCount: number): boolean {
  if (state.phase !== 'playing' || state.current !== move.seat) return true;
  if (state.turnCount !== turnCount) return true;
  switch (state.turn.stage) {
    case 'choose':
      return move.type !== 'play' && move.type !== 'draw' && move.type !== 'firePower';
    case 'drawnDecision':
      return move.type !== 'play' && move.type !== 'keep';
    case 'awaitingSettle':
      return true;
  }
}

/** A `slam` entry is stale when its window is gone or its card is no longer that seat's twin. */
export function slamEntryStale(state: MatchState, move: SeatMove): boolean {
  if (move.type !== 'slam' || state.phase !== 'playing') return true;
  const w = state.slamWindow;
  if (!w || w.opensAt === null || w.closesAt === null) return true;
  if (move.at < w.opensAt || move.at >= w.closesAt) return true;
  return slamTwin(view(state, move.seat)) !== move.card;
}
