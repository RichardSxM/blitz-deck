// Twist slot: Blitz Meter and powers (AC-20, built by #8). Owns meter fills. The powers and
// `firePower` live in `powers/` (#9, spec 0008).

import type { Seat } from '../types';
import { emit, seatOf, type Ctx } from './context';
import type { TwistSlot } from './twists';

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
