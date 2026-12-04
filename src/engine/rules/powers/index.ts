// The power registry (spec 0008 AC-1, AC-2) and `firePower`, the one way a power runs.
// Firing is a free action on your own choosing turn: it empties a full meter, runs the power,
// and waits for `settle` again on the same seat (which restarts the turn clock).

import { CHARACTERS } from '../../characters';
import type {
  ErrorCode,
  FireBlock,
  FirePowerMove,
  MatchState,
  PlayerView,
  PowerId,
  Seat,
} from '../../types';
import { emit, seatOf, type Ctx } from '../context';
import { freeze } from './freeze';
import type { Power, PowerInput } from './power';
import { shield } from './shield';
import { steal } from './steal';
import { wildfire } from './wildfire';

export const POWERS: Readonly<Record<PowerId, Power>> = { freeze, wildfire, steal, shield };

export function inputFromState(state: MatchState, seat: Seat): PowerInput {
  return {
    seat,
    hand: seatOf(state, seat).hand,
    activeColor: state.activeColor,
    seats: state.seats.map((s) => ({ meter: s.meter, frozen: s.frozen, shielded: s.shield > 0 })),
  };
}

export function inputFromView(v: PlayerView): PowerInput {
  return { seat: v.seat, hand: v.hand, activeColor: v.activeColor, seats: v.seats };
}

/** The hints `legalPlays` adds for a seat whose power could fire but for its own rules. */
export function powerHints(
  power: Power,
  input: PowerInput,
): { canFire: boolean; powerTargets: Seat[]; powerCards: number[]; fireBlock: FireBlock | null } {
  const canFire = power.canFire(input);
  return {
    canFire,
    powerTargets: power.targets(input),
    powerCards: power.burnable(input),
    fireBlock: canFire ? null : power.block,
  };
}

/** Checks in the order spec 0008 AC-2 fixes; the first failure wins. */
export function firePower(ctx: Ctx, move: FirePowerMove): ErrorCode | null {
  const s = ctx.state;
  // `apply`'s time contract already rejects a move before `settle` (NOT_SETTLED).
  if (move.seat !== s.current || s.turn.stage === 'awaitingSettle') return 'NOT_YOUR_TURN';
  // Like `draw`, any other action while deciding on a drawn card is wrong for that reason.
  if (s.turn.stage === 'drawnDecision') return 'NOT_DRAWN_CARD';
  const st = seatOf(s, move.seat);
  const characterId = st.characterId;
  if (characterId === null) return 'NO_POWER';
  if (st.meter < s.rules.meterMax) return 'METER_NOT_FULL';
  const powerId = CHARACTERS[characterId].powerId;
  const power = POWERS[powerId];
  const input = inputFromState(s, move.seat);
  if (!power.canFire(input)) return 'NO_TARGET';
  const args: unknown = move.args;
  if (!power.argsOk(input, args)) return 'BAD_POWER_ARGS';

  st.meter = 0;
  st.stats.powersFired += 1;
  emit(ctx, { type: 'meterChanged', seat: move.seat, meter: 0 });
  const a = args as { target?: Seat; cards?: number[] } | undefined;
  emit(ctx, {
    type: 'powerFired',
    seat: move.seat,
    characterId,
    powerId,
    ...(a?.target !== undefined ? { target: a.target } : {}),
    ...(a?.cards !== undefined ? { cards: [...a.cards] } : {}),
  });
  power.fire(ctx, move.seat, args);
  s.turn = { stage: 'awaitingSettle', after: 'choose', drawnCard: null, deadline: null };
  return null;
}
