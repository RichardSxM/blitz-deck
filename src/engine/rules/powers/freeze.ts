// Freeze (Frostbyte, spec 0008 AC-3): the target's next turn is skipped. The skip itself
// lives in `beginTurn` (turns.ts).

import { emit, seatOf } from '../context';
import { otherSeats, targetArgOk, type Power } from './power';

export const freeze: Power = {
  block: 'noTarget',
  targets: (input) => otherSeats(input, (s) => !s.frozen && !s.shielded),
  burnable: () => [],
  canFire: (input) => freeze.targets(input).length > 0,
  argsOk: (input, args) => targetArgOk(freeze.targets(input), args),
  fire(ctx, seat, args) {
    const target = (args as { target: number }).target;
    seatOf(ctx.state, target).frozen = true;
    emit(ctx, { type: 'frozen', seat: target, by: seat });
  },
};
