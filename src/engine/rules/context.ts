// Shared plumbing for the rules modules. `apply` clones the state once into a draft,
// the rules mutate that draft, and a rejected move simply throws the draft away.

import type { EngineEvent, MatchState, Seat, SeatState } from '../types';

export interface Ctx {
  /** The draft: a private clone, safe to mutate. */
  state: MatchState;
  events: EngineEvent[];
  /** The move's `at`, stamped on every event it emits. */
  at: number;
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type EventInput = DistributiveOmit<EngineEvent, 'at'>;

export function emit(ctx: Ctx, event: EventInput): void {
  ctx.events.push({ ...event, at: ctx.at } as EngineEvent);
}

export function seatOf(state: MatchState, seat: Seat): SeatState {
  const s = state.seats[seat];
  if (!s) throw new Error(`Engine bug: seat ${seat} does not exist`);
  return s;
}

/** The seat `steps` places on from `from` in the current direction, wrapped positive. */
export function seatAfter(state: MatchState, from: Seat, steps: number): Seat {
  const n = state.seats.length;
  return (((from + state.direction * steps) % n) + n) % n;
}

export function isSeat(state: MatchState, seat: unknown): seat is Seat {
  return (
    typeof seat === 'number' && Number.isInteger(seat) && seat >= 0 && seat < state.seats.length
  );
}

export function topOf(state: MatchState): number {
  const top = state.discard[state.discard.length - 1];
  if (top === undefined) throw new Error('Engine bug: the discard pile is empty');
  return top;
}

/**
 * The draft `apply` mutates: a full copy of every mutable part of the state, field by
 * field (a generic deep clone is the hottest path in a simulation). `rules` is fixed for
 * the match and never mutated, so it is copied shallowly.
 */
export function cloneState(s: MatchState): MatchState {
  return {
    ...s,
    rules: { ...s.rules, twists: { ...s.rules.twists } },
    rng: [s.rng[0], s.rng[1], s.rng[2], s.rng[3]],
    seats: s.seats.map((seat) => ({ ...seat, hand: seat.hand.slice(), stats: { ...seat.stats } })),
    drawPile: s.drawPile.slice(),
    discard: s.discard.slice(),
    turn: { ...s.turn },
    penalty: s.penalty ? { ...s.penalty } : null,
    slamWindow: s.slamWindow
      ? { ...s.slamWindow, claims: s.slamWindow.claims.map((c) => ({ ...c })) }
      : null,
    heldMove: s.heldMove ? cloneJson(s.heldMove) : null,
    blitzWindows: s.blitzWindows.map((w) => ({ ...w })),
    bomb: s.bomb ? { ...s.bomb } : null,
    result: s.result ? s.result.map((p) => ({ ...p })) : null,
  };
}

/** Plain JSON deep clone (state, moves and events hold nothing else). */
export function cloneJson<T>(value: T): T {
  if (Array.isArray(value)) return value.map(cloneJson) as T;
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value))
      out[key] = cloneJson((value as Record<string, unknown>)[key]);
    return out as T;
  }
  return value;
}
