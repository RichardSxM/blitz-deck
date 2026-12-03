// Shield (Aegis, spec 0008 AC-6): untargetable, and the next stack you would take bounces on
// to the next seat. Lasts until the end of your next turn that starts after the fire.

import type { Seat } from '../../types';
import { emit, seatOf, type Ctx } from '../context';
import type { Power } from './power';
import { seatAfter } from '../turns';

/** Own turn ends a fresh shield lasts: the one it was fired in, then your next. */
const SHIELD_TURNS = 2;

export const shield: Power = {
  block: 'shielded',
  targets: () => [],
  burnable: () => [],
  canFire: (input) => !(input.seats[input.seat]?.shielded ?? false),
  argsOk: (_input, args) => args === undefined,
  fire(ctx, seat) {
    seatOf(ctx.state, seat).shield = SHIELD_TURNS;
    emit(ctx, { type: 'shieldUp', seat });
  },
};

/**
 * One of the seat's turns is over: a turn leaving it, or a Block skipping it (a skipped turn
 * counts as that turn). The shield expires when the count reaches 0.
 */
export function tickShield(ctx: Ctx, seat: Seat): void {
  const st = seatOf(ctx.state, seat);
  if (st.shield === 0) return;
  st.shield = st.shield === 2 ? 1 : 0;
  if (st.shield === 0) emit(ctx, { type: 'shieldDown', seat, reason: 'expired' });
}

/**
 * A shielded seat about to take a pending stack sends it on instead: it draws nothing, the
 * shield drops, and the stack (same amount) aims at the next seat. Returns false, doing
 * nothing, when there is no stack or no shield. The caller passes the turn.
 */
export function bounceStack(ctx: Ctx, seat: Seat): boolean {
  const s = ctx.state;
  const st = seatOf(s, seat);
  if (!s.penalty || st.shield === 0) return false;
  emit(ctx, {
    type: 'penaltyBounced',
    from: seat,
    to: seatAfter(s, seat, 1),
    amount: s.penalty.amount,
  });
  st.shield = 0;
  emit(ctx, { type: 'shieldDown', seat, reason: 'bounced' });
  return true;
}
