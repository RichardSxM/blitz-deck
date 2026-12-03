// Turn order (spec 0002, Turn order math) and starting turns.

import type { MatchState, Seat } from '../types';
import { emit, seatOf, type Ctx } from './context';
import { endMatch } from './end';
import { takePenalty } from './piles';
import { tickShield } from './powers/shield';

/** The seat `steps` places on from `from` in the current direction, wrapped positive. */
export function seatAfter(state: MatchState, from: Seat, steps: number): Seat {
  const n = state.seats.length;
  return (((from + state.direction * steps) % n) + n) % n;
}

/**
 * Starts `seat`'s turn: it waits for `settle`, then moves to `choose`. Reaching `turnCap`
 * turns ends the match instead (AC-11).
 *
 * #9 (spec 0008): the turn leaving `current` ticks its shield down (AC-6). A frozen seat's
 * turn never begins (AC-3): it takes any stack aimed at it, thaws, and is skipped, with no
 * `turnStarted` and no `turnCount`, and the turn moves on to the next seat. Each skip thaws
 * one seat, so this always ends.
 */
export function beginTurn(ctx: Ctx, seat: Seat): void {
  const s = ctx.state;
  tickShield(ctx, s.current);
  let next = seat;
  while (seatOf(s, next).frozen) {
    if (s.penalty) {
      takePenalty(ctx, next);
      if (s.phase === 'over') return;
    }
    seatOf(s, next).frozen = false;
    emit(ctx, { type: 'turnSkipped', seat: next, reason: 'freeze' });
    next = seatAfter(s, next, 1);
  }
  s.current = next;
  s.turn = { stage: 'awaitingSettle', after: 'choose', drawnCard: null, deadline: null };
  s.turnCount += 1;
  emit(ctx, { type: 'turnStarted', seat: next, turnCount: s.turnCount });
  if (s.turnCount >= s.rules.turnCap) endMatch(ctx, 'turnCap');
}

/** Ends the current turn with no skips: play moves to the next seat. */
export function passTurn(ctx: Ctx): void {
  beginTurn(ctx, seatAfter(ctx.state, ctx.state.current, 1));
}
