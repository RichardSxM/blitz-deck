// Going out, ranking and the stall guard (AC-10, AC-11, AC-17).

import { handPoints } from '../cards';
import type { MatchEndReason, MatchState, Placing } from '../types';
import { cloneJson, emit, type Ctx } from './context';

/**
 * Ranks every seat by fewest cards, then lowest hand points. Seats still tied share the
 * best place, numbered like a sports table (1, 2, 2, 4). A seat that went out has 0 cards
 * and 0 points, so it is always alone in 1st.
 */
export function rankSeats(state: MatchState): Placing[] {
  const rows = state.seats
    .map((s, seat) => ({ seat, cardsLeft: s.hand.length, handPoints: handPoints(s.hand) }))
    .sort((x, y) => x.cardsLeft - y.cardsLeft || x.handPoints - y.handPoints || x.seat - y.seat);
  const result: Placing[] = [];
  rows.forEach((row, i) => {
    const prev = rows[i - 1];
    const prevPlacing = result[i - 1];
    const tied =
      prev !== undefined && prev.cardsLeft === row.cardsLeft && prev.handPoints === row.handPoints;
    result.push({ ...row, place: tied && prevPlacing ? prevPlacing.place : i + 1 });
  });
  return result;
}

/** Ends the match: no deadline stays pending once `phase` is `'over'`. */
export function endMatch(ctx: Ctx, reason: MatchEndReason): void {
  const s = ctx.state;
  s.phase = 'over';
  s.penalty = null;
  s.blitzWindows = [];
  s.slamWindow = null;
  s.heldMove = null;
  s.bomb = null;
  s.turn.deadline = null;
  s.result = rankSeats(s);
  emit(ctx, {
    type: 'matchOver',
    reason,
    result: cloneJson(s.result),
    stats: s.seats.map((seat) => ({ ...seat.stats })),
  });
}
