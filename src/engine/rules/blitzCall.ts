// BLITZ! call windows and the missed call penalty (AC-9).

import type { CallBlitzMove, ErrorCode } from '../types';
import { emit, isSeat, seatOf, type Ctx } from './context';
import { drawCards } from './piles';

export function callBlitz(ctx: Ctx, move: CallBlitzMove): ErrorCode | null {
  const s = ctx.state;
  if (!isSeat(s, move.seat)) return 'NOT_YOUR_TURN';
  const seat = seatOf(s, move.seat);
  if (seat.hand.length !== 1) return 'NOT_ONE_CARD';
  if (seat.calledBlitz) return 'ALREADY_CALLED';
  seat.calledBlitz = true;
  s.blitzWindows = s.blitzWindows.filter((w) => w.seat !== move.seat);
  emit(ctx, { type: 'blitzCalled', seat: move.seat });
  return null;
}

/** `settle` times every untimed window from its own `at`. */
export function timeBlitzWindows(ctx: Ctx): void {
  for (const w of ctx.state.blitzWindows) {
    if (w.deadline === null) w.deadline = ctx.at + ctx.state.rules.blitzCallMs;
  }
}

/**
 * Tick step 2: windows due at `ctx.at` are missed, in seat order from the current seat.
 * A miss draws `blitzPenalty` cards. This is a side effect: it never touches the turn.
 */
export function expireBlitzWindows(ctx: Ctx): void {
  const s = ctx.state;
  const n = s.seats.length;
  for (let k = 0; k < n; k++) {
    const seat = (s.current + k) % n;
    const window = s.blitzWindows.find((w) => w.seat === seat);
    if (!window || window.deadline !== ctx.at) continue;
    s.blitzWindows = s.blitzWindows.filter((w) => w !== window);
    seatOf(s, seat).stats.blitzMisses += 1;
    emit(ctx, { type: 'blitzMissed', seat, penalty: s.rules.blitzPenalty });
    drawCards(ctx, seat, s.rules.blitzPenalty, 'blitzPenalty');
  }
}
