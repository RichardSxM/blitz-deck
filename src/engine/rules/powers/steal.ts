// Steal (Glitch, spec 0008 AC-5): takes a rival's meter, one short of full, and empties theirs.

import { emit, seatOf } from '../context';
import { otherSeats, targetArgOk, type Power } from './power';

export const steal: Power = {
  block: 'noTarget',
  targets: (input) => otherSeats(input, (s) => s.meter >= 1 && !s.shielded),
  burnable: () => [],
  canFire: (input) => steal.targets(input).length > 0,
  argsOk: (input, args) => targetArgOk(steal.targets(input), args),
  fire(ctx, seat, args) {
    const s = ctx.state;
    const targetSeat = (args as { target: number }).target;
    const target = seatOf(s, targetSeat);
    const firer = seatOf(s, seat);
    // Never full, so stealing can never arm the firer for a second fire in a row.
    const taken = Math.min(target.meter, s.rules.meterMax - 1);
    target.meter = 0;
    firer.meter = taken;
    emit(ctx, { type: 'meterChanged', seat: targetSeat, meter: 0 });
    emit(ctx, { type: 'meterChanged', seat, meter: taken });
  },
};
