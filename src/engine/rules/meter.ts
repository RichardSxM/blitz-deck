// Twist slot: Blitz Meter and powers (AC-20, built by #8).
// Owns meter fills, firePower and the test.surge power. Firing restarts the turn clock at
// the next `settle`, because firePower puts the turn back into `awaitingSettle`.

import type { ErrorCode, FirePowerMove, Seat } from '../types';
import { emit, seatOf, type Ctx } from './context';
import { drawCards } from './piles';
import type { TwistSlot } from './twists';
import { seatAfter } from './turns';

export const meter: TwistSlot = { twist: 'meter', feature: '#8', acs: 'AC-20', built: true };

/**
 * Adds `amount` to a seat's meter, capped at `meterMax`. Emits `meterChanged` only when the
 * value moves, and `powerArmed` when it reaches full on a seat that has a character (a seat
 * without one fills too, but has nothing to arm). Does nothing with the meter off.
 */
export function fillMeter(ctx: Ctx, seat: Seat, amount: number): void {
  const s = ctx.state;
  if (!s.rules.twists.meter || amount <= 0) return;
  const st = seatOf(s, seat);
  const next = Math.min(s.rules.meterMax, st.meter + amount);
  if (next === st.meter) return;
  st.meter = next;
  emit(ctx, { type: 'meterChanged', seat, meter: next });
  if (next === s.rules.meterMax && st.characterId !== null) {
    emit(ctx, { type: 'powerArmed', seat });
  }
}

/**
 * The one power until #9 adds real ones: the next seat draws 1. Every non null
 * `characterId` runs it.
 */
function testSurge(ctx: Ctx, seat: Seat): void {
  drawCards(ctx, seatAfter(ctx.state, seat, 1), 1, 'power');
}

/**
 * A free action on your own turn while choosing: empties a full meter, runs the power, and
 * waits for `settle` again on the same seat (which restarts the turn clock).
 */
export function firePower(ctx: Ctx, move: FirePowerMove): ErrorCode | null {
  const s = ctx.state;
  if (move.seat !== s.current) return 'NOT_YOUR_TURN';
  // Like `draw`, any other action while deciding on a drawn card is wrong for that reason.
  if (s.turn.stage === 'drawnDecision') return 'NOT_DRAWN_CARD';
  const st = seatOf(s, move.seat);
  if (st.characterId === null) return 'NO_POWER';
  if (st.meter < s.rules.meterMax) return 'METER_NOT_FULL';

  st.meter = 0;
  st.stats.powersFired += 1;
  emit(ctx, { type: 'meterChanged', seat: move.seat, meter: 0 });
  emit(ctx, { type: 'powerFired', seat: move.seat, characterId: st.characterId });
  testSurge(ctx, move.seat);
  s.turn = { stage: 'awaitingSettle', after: 'choose', drawnCard: null, deadline: null };
  return null;
}
