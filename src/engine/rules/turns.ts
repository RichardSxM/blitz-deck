// Turn order (spec 0002, Turn order math) and starting turns.

import type { MatchState, Seat } from '../types';
import { emit, type Ctx } from './context';
import { endMatch } from './end';

/** The seat `steps` places on from `from` in the current direction, wrapped positive. */
export function seatAfter(state: MatchState, from: Seat, steps: number): Seat {
  const n = state.seats.length;
  return (((from + state.direction * steps) % n) + n) % n;
}

/**
 * Starts `seat`'s turn: it waits for `settle`, then moves to `choose`. Reaching `turnCap`
 * turns ends the match instead (AC-11).
 */
export function beginTurn(ctx: Ctx, seat: Seat): void {
  const s = ctx.state;
  s.current = seat;
  s.turn = { stage: 'awaitingSettle', after: 'choose', drawnCard: null, deadline: null };
  s.turnCount += 1;
  emit(ctx, { type: 'turnStarted', seat, turnCount: s.turnCount });
  if (s.turnCount >= s.rules.turnCap) endMatch(ctx, 'turnCap');
}

/** Ends the current turn with no skips: play moves to the next seat. */
export function passTurn(ctx: Ctx): void {
  beginTurn(ctx, seatAfter(ctx.state, ctx.state.current, 1));
}
