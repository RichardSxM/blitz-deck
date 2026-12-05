// Twist slot: Hot Potato Bomb (spec 0002 AC-24; built by #12, spec 0011 AC-1).
// Owns lighting and passing (after a play's or winning slam's `beginTurn`), `explodesAt` at
// `settle`, and tick step 3 (the blast).

import { randInt } from '../rng';
import type { Seat } from '../types';
import { emit, seatOf, type Ctx } from './context';
import { drawCards } from './piles';
import type { TwistSlot } from './twists';

export const bomb: TwistSlot = { twist: 'bomb', feature: '#12', acs: 'AC-24', built: true };

/** Cards the holder draws when the bomb blows (fewer if both piles run short). */
export const BLAST_DRAW = 4;

/**
 * Called by `play` and the winning slam right after `beginTurn`, so `current` is the seat
 * that takes the next turn (frozen seats already skipped). A play that ended the match
 * (out or turn cap) does nothing and draws no RNG.
 *
 * No bomb lit and the play held a Bomb: light it on `current` with a seeded fuse, drawn after
 * any reshuffle `beginTurn` caused. A bomb lit and `from` is its holder: pass it to `current`,
 * or keep it (no event) when `current` is the holder itself. A Bomb played while one is lit
 * is a plain color keeping wild. `bombLit` and `bombPassed` are always the batch's last event.
 */
export function lightOrPass(ctx: Ctx, from: Seat, hadBombCard: boolean): void {
  const s = ctx.state;
  if (!s.rules.twists.bomb || s.phase !== 'playing') return;
  const to = s.current;
  if (s.bomb === null) {
    if (!hadBombCard) return;
    const { fuseMinMs, fuseMaxMs } = s.rules;
    const fuseMs = fuseMinMs + randInt(s.rng, fuseMaxMs - fuseMinMs + 1);
    s.bomb = { holder: to, fuseMs, explodesAt: null };
    emit(ctx, { type: 'bombLit', holder: to, fuseMs });
    return;
  }
  if (s.bomb.holder !== from || to === from) return;
  s.bomb.holder = to;
  emit(ctx, { type: 'bombPassed', from, to });
}

/** `settle` starts the fuse of a freshly lit bomb. A burning fuse is never reset. */
export function timeBomb(ctx: Ctx): void {
  const b = ctx.state.bomb;
  if (b && b.explodesAt === null) b.explodesAt = ctx.at + b.fuseMs;
}

/**
 * Tick step 3: the holder draws 4 (reason `bomb`). Turn order, `current`, the stage, the turn
 * deadline and any pending penalty stay as they were. The draw goes through `drawCards`, so it
 * clears the holder's BLITZ! call and window like any other draw.
 */
export function blast(ctx: Ctx): void {
  const s = ctx.state;
  const b = s.bomb;
  if (s.phase !== 'playing' || !b || b.explodesAt !== ctx.at) return;
  emit(ctx, { type: 'bombExploded', holder: b.holder });
  seatOf(s, b.holder).stats.bombBlasts += 1;
  s.bomb = null;
  drawCards(ctx, b.holder, BLAST_DRAW, 'bomb');
}
