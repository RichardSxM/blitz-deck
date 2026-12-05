// Twist slot: Slam-In (spec 0002 AC-22, AC-23; built by #10, spec 0009 AC-1).
// Owns the slam window (pending after a slammable play, opened at `settle`, closed by tick
// step 1), slam claims, the current seat's held move, and the resolution at close.

import { cardOf } from '../cards';
import { lightOrPass } from './bomb';
import type { CardId, ErrorCode, Move, PlayerView, Seat, SlamMove } from '../types';
import { cloneJson, emit, isSeat, seatAfter, seatOf, topOf, type Ctx } from './context';
import { endMatch } from './end';
import { handChanged, removeFromHand } from './hands';
import { fillMeter } from './meter';
import { takePenalty } from './piles';
import { tickShield } from './powers/shield';
import { randInt } from '../rng';
import { beginTurn } from './turns';
import type { TwistSlot } from './twists';

export const slam: TwistSlot = {
  twist: 'slamIn',
  feature: '#10',
  acs: 'AC-22, AC-23',
  built: true,
};

/** Moves the current seat sends that wait for an open window to close (AC-23). */
export type HoldableMove = Extract<Move, { type: 'play' | 'draw' | 'keep' | 'firePower' }>;

/** A number or a colored action can be slammed; a Wild, Wild +4 or Bomb never. */
export function isSlammable(card: CardId): boolean {
  return cardOf(card).color !== null;
}

/** The exact twin of `target`: same color and same face, a different card. */
export function isTwin(card: CardId, target: CardId): boolean {
  if (card === target) return false;
  const c = cardOf(card);
  const t = cardOf(target);
  return c.color !== null && c.color === t.color && c.face === t.face;
}

/** True once `settle` has timed the window. Until then it is pending. */
export function windowOpen(ctx: Ctx): boolean {
  return ctx.state.slamWindow?.opensAt != null;
}

/**
 * Called by `play` after its effects, before the next turn begins: a slammable top card
 * leaves a pending window. A play that ends the match never reaches here (and `endMatch`
 * clears any window). Slams never call this, so a slam cannot be slammed.
 */
export function openPendingWindow(ctx: Ctx, playedBy: Seat): void {
  const s = ctx.state;
  if (!s.rules.twists.slamIn) return;
  const top = topOf(s);
  if (!isSlammable(top)) return;
  s.slamWindow = { target: top, playedBy, opensAt: null, closesAt: null, claims: [] };
}

/** `settle` times a pending window from its own `at`. Hands are never checked (AC-22). */
export function timeSlamWindow(ctx: Ctx): void {
  const w = ctx.state.slamWindow;
  if (!w || w.opensAt !== null) return;
  w.opensAt = ctx.at;
  w.closesAt = ctx.at + ctx.state.rules.slamWindowMs;
  emit(ctx, {
    type: 'slamWindowOpened',
    target: w.target,
    opensAt: w.opensAt,
    closesAt: w.closesAt,
  });
}

/** Validation in a fixed order; a claim is stored, never applied, until the window closes. */
export function claim(ctx: Ctx, move: SlamMove): ErrorCode | null {
  const s = ctx.state;
  const w = s.slamWindow;
  if (!w || w.opensAt === null || w.closesAt === null) return 'NO_SLAM_WINDOW';
  if (move.at < w.opensAt || move.at >= w.closesAt) return 'NO_SLAM_WINDOW';
  if (!isSeat(s, move.seat)) return 'NOT_YOUR_TURN';
  if (move.seat === w.playedBy) return 'OWN_PLAY';
  if (w.claims.some((c) => c.seat === move.seat)) return 'ALREADY_CLAIMED';
  if (!seatOf(s, move.seat).hand.includes(move.card)) return 'CARD_NOT_IN_HAND';
  if (!isTwin(move.card, w.target)) return 'NOT_A_TWIN';
  w.claims.push({
    seat: move.seat,
    card: move.card,
    at: move.at,
    ...(move.blitz === true ? { blitz: true as const } : {}),
  });
  return null;
}

/**
 * AC-23: a move by the current seat while a window is open is checked against a throwaway
 * copy of the state, then stored as `heldMove`. `run` is the plain rule for the move.
 */
export function holdMove(
  ctx: Ctx,
  move: HoldableMove,
  run: (ctx: Ctx, move: HoldableMove) => ErrorCode | null,
  clone: (ctx: Ctx) => Ctx,
): ErrorCode | null {
  const s = ctx.state;
  if (s.heldMove !== null && move.seat === s.current) return 'MOVE_ALREADY_HELD';
  const error = run(clone(ctx), move);
  if (error) return error;
  s.heldMove = cloneJson(move);
  emit(ctx, { type: 'moveHeld', seat: move.seat });
  return null;
}

/**
 * Tick step 1: the window closes. The earliest claim wins (exact ties: the seeded RNG, among
 * the tied claims in seat order). A held move earlier than every claim wins instead, and a
 * claim at the same `at` as the held move beats it. Events: `heldMoveRejected` (if a slam
 * drops the held move), `slamWindowClosed`, then the winner's slam or the held move.
 */
export function closeSlamWindow(
  ctx: Ctx,
  runHeld: (ctx: Ctx, move: HoldableMove) => ErrorCode | null,
): void {
  const s = ctx.state;
  const w = s.slamWindow;
  if (!w || w.closesAt !== ctx.at) return;
  const held = s.heldMove as HoldableMove | null;
  s.slamWindow = null;
  s.heldMove = null;

  const first = w.claims.reduce((min, c) => Math.min(min, c.at), Infinity);
  const claimWins = w.claims.length > 0 && (held === null || first <= held.at);
  if (!claimWins) {
    emit(ctx, { type: 'slamWindowClosed', winner: null });
    if (held) applyHeld(ctx, held, runHeld);
    return;
  }

  const tied = w.claims.filter((c) => c.at === first).sort((x, y) => x.seat - y.seat);
  const winner = tied.length === 1 ? tied[0] : tied[randInt(s.rng, tied.length)];
  if (!winner) throw new Error('Engine bug: a slam window closed with no winning claim');
  if (held) emit(ctx, { type: 'heldMoveRejected', seat: held.seat });
  emit(ctx, { type: 'slamWindowClosed', winner: winner.seat });
  winSlam(ctx, winner.seat, winner.card, winner.blitz === true);
}

/** The held move is applied with its own `at` and checked again (AC-23). */
function applyHeld(
  ctx: Ctx,
  held: HoldableMove,
  runHeld: (ctx: Ctx, move: HoldableMove) => ErrorCode | null,
): void {
  const heldCtx: Ctx = { state: ctx.state, events: [], at: held.at };
  // The rule mutates only on success (every check runs before the first write).
  const error = runHeld(heldCtx, held);
  if (error) {
    emit(ctx, { type: 'heldMoveRejected', seat: held.seat });
    return;
  }
  ctx.events.push(...heldCtx.events);
}

/**
 * The winning slam counts as the slammer's turn (AC-22): seats from the current seat up to
 * the slammer lose their turn, the card's effect applies as if the slammer played it, and
 * play continues from the slammer. A slammed Draw 2 on a pending stack adds 2 and aims at
 * the seat after the slammer; the slammer fills the meter by 1 (the slam), not the stack +1.
 */
function winSlam(ctx: Ctx, slammer: Seat, card: CardId, blitz: boolean): void {
  const s = ctx.state;
  const seat = seatOf(s, slammer);

  for (let at = s.current; at !== slammer; at = seatAfter(s, at, 1)) {
    emit(ctx, { type: 'turnSkipped', seat: at });
    tickShield(ctx, at);
  }
  s.current = slammer;

  removeFromHand(seat.hand, card);
  s.discard.push(card);
  handChanged(s, slammer);
  seat.stats.cardsPlayed += 1;
  seat.stats.slams += 1;
  emit(ctx, { type: 'slamWon', seat: slammer, card });
  fillMeter(ctx, slammer, 1);

  const c = cardOf(card);
  if (c.color !== null) s.activeColor = c.color;
  let skipped = 0;
  if (c.face === 'skip') skipped = 1;
  else if (c.face === 'reverse') {
    if (s.seats.length === 2) skipped = 1;
    else {
      s.direction = s.direction === 1 ? -1 : 1;
      emit(ctx, { type: 'directionReversed', direction: s.direction });
    }
  } else if (c.face === 'draw2') {
    if (s.penalty) seat.stats.stacksPassed += 1;
    s.penalty = { amount: (s.penalty?.amount ?? 0) + 2 };
  }
  for (let k = 1; k <= skipped; k++) {
    const skippedSeat = seatAfter(s, slammer, k);
    emit(ctx, { type: 'turnSkipped', seat: skippedSeat });
    tickShield(ctx, skippedSeat);
  }
  const next = seatAfter(s, slammer, skipped + 1);
  if (s.penalty) {
    emit(ctx, { type: 'penaltyStacked', seat: slammer, amount: s.penalty.amount, target: next });
  }

  if (seat.hand.length === 1) {
    if (blitz) {
      seat.calledBlitz = true;
      emit(ctx, { type: 'blitzCalled', seat: slammer });
    } else {
      s.blitzWindows.push({ seat: slammer, deadline: null });
    }
  }

  if (seat.hand.length === 0) {
    if (s.penalty) takePenalty(ctx, next);
    endMatch(ctx, 'out');
    return;
  }
  beginTurn(ctx, next);
  // A winning slam by the holder passes the bomb (spec 0011 AC-1). A slammed card is never a Bomb.
  lightOrPass(ctx, slammer, false);
}

/**
 * The card in the viewing seat's hand that is the exact twin of the window's target, while a
 * window exists (pending or open), the seat did not play the target and has not claimed yet.
 * Timing free (spec 0009 AC-2). Each colored card has 2 copies, so at most one seat holds it.
 */
export function slamTwin(v: PlayerView): CardId | null {
  const w = v.slamWindow;
  if (v.phase !== 'playing' || !w || w.playedBy === v.seat || w.myClaim !== null) return null;
  return v.hand.find((id) => isTwin(id, w.target)) ?? null;
}

/** `slamTwin` while the window is open at `v.now` (spec 0009 AC-2). */
export function slammableOf(v: PlayerView): CardId | null {
  const w = v.slamWindow;
  if (!w || w.opensAt === null || w.closesAt === null) return null;
  if (v.now < w.opensAt || v.now >= w.closesAt) return null;
  return slamTwin(v);
}
