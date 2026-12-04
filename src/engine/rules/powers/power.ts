// The shape every power shares (spec 0008 AC-1, AC-2). A power decides who it can hit and what
// it can burn from public seat state plus the firer's own hand only, so `legalPlays` (from a
// view) and `apply` (from the state) always agree.

import type { CardId, Color, FireBlock, Seat } from '../../types';
import type { Ctx } from '../context';

/** What a seat publicly shows, as a power sees it. */
export interface PowerSeat {
  meter: number;
  frozen: boolean;
  shielded: boolean;
}

/** Everything a power may read: the firer's own hand plus public table state. */
export interface PowerInput {
  seat: Seat;
  hand: readonly CardId[];
  activeColor: Color;
  seats: readonly PowerSeat[];
}

export interface Power {
  /** Why it cannot fire, when every other fire condition holds. */
  block: FireBlock;
  canFire(input: PowerInput): boolean;
  /** Seats it may hit (Freeze, Steal). */
  targets(input: PowerInput): Seat[];
  /** Cards it may burn (Wildfire). */
  burnable(input: PowerInput): CardId[];
  /** Whether `args` has exactly this power's shape and passes its rules. */
  argsOk(input: PowerInput, args: unknown): boolean;
  /** Runs the effect. Called only after `canFire` and `argsOk` both passed. */
  fire(ctx: Ctx, seat: Seat, args: unknown): void;
}

/** A plain object whose own keys are exactly `keys`. */
export function hasExactKeys(
  value: unknown,
  keys: readonly string[],
): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((k) => own.includes(k));
}

/** Other seats, in seat order, that pass `ok`. */
export function otherSeats(input: PowerInput, ok: (s: PowerSeat) => boolean): Seat[] {
  const out: Seat[] = [];
  input.seats.forEach((s, i) => {
    if (i !== input.seat && ok(s)) out.push(i);
  });
  return out;
}

/** `{ target }` naming one of `targets`. */
export function targetArgOk(targets: readonly Seat[], args: unknown): boolean {
  return hasExactKeys(args, ['target']) && targets.includes(args.target as Seat);
}
