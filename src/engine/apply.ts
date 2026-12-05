// The one reducer (spec 0002, Decision): `apply(state, move)` returns the new state and its
// events, or a typed error with the input state object untouched. Time enters only through
// moves: `settle` says an animation landed, `tick` says a deadline was reached (AC-13).

import { nextDeadline } from './deadline';
import { callBlitz, expireBlitzWindows, timeBlitzWindows } from './rules/blitzCall';
import { blast, timeBomb } from './rules/bomb';
import { draw, keep, play } from './rules/classic';
import { timeOut, timeTurn } from './rules/clock';
import { cloneState, type Ctx } from './rules/context';
import { endMatch } from './rules/end';
import { firePower } from './rules/powers';
import {
  claim,
  closeSlamWindow,
  holdMove,
  timeSlamWindow,
  windowOpen,
  type HoldableMove,
} from './rules/slam';
import type { ApplyResult, ErrorCode, MatchState, Move } from './types';

/**
 * Moves allowed while the turn waits for `settle` (besides `settle` itself). A `slam` is
 * checked against its window instead, so a claim on a pending window says `NO_SLAM_WINDOW`.
 */
const ALLOWED_UNSETTLED = new Set<Move['type']>(['callBlitz', 'tick', 'settle', 'slam']);

function settle(ctx: Ctx): ErrorCode | null {
  const s = ctx.state;
  if (s.turn.stage !== 'awaitingSettle') return 'NOTHING_TO_SETTLE';
  if (ctx.at - s.now > s.rules.maxSettleMs) return 'SETTLE_TOO_LATE';
  s.turn.stage = s.turn.after;
  // Shot Clock (#11) sets `turn.deadline`; the bomb (#12) sets `explodesAt` on a fresh light.
  timeTurn(ctx);
  timeBomb(ctx);
  timeSlamWindow(ctx);
  timeBlitzWindows(ctx);
  return null;
}

/**
 * Resolves every deadline due at `ctx.at`, in the fixed order: slam window close, BLITZ!
 * windows, bomb blast, turn or draw decision timeout, match cap. Each step reads the state
 * again, so a step that clears a later deadline means that one is skipped.
 */
function tick(ctx: Ctx): void {
  const s = ctx.state;
  // 1. Slam window close (#10).
  closeSlamWindow(ctx, runSeatMove);
  // 2. BLITZ! windows.
  expireBlitzWindows(ctx);
  // 3. Bomb blast (#12).
  blast(ctx);
  // 4. Turn or draw decision timeout (#11).
  timeOut(ctx);
  // 5. Match cap.
  if (s.phase === 'playing' && ctx.at >= s.rules.matchCapMs) endMatch(ctx, 'matchCap');
}

/** The plain rule for a turn move, with no window check. */
function runSeatMove(ctx: Ctx, move: HoldableMove): ErrorCode | null {
  switch (move.type) {
    case 'play':
      return play(ctx, move);
    case 'draw':
      return draw(ctx, move);
    case 'keep':
      return keep(ctx, move);
    case 'firePower':
      return firePower(ctx, move);
  }
}

/** A throwaway copy for checking a move before it is held. */
const scratch = (ctx: Ctx): Ctx => ({ state: cloneState(ctx.state), events: [], at: ctx.at });

function dispatch(ctx: Ctx, move: Move): ErrorCode | null {
  switch (move.type) {
    case 'settle':
      return settle(ctx);
    case 'tick':
      tick(ctx);
      return null;
    case 'play':
    case 'draw':
    case 'keep':
    case 'firePower':
      // AC-23: while a slam window is open, the turn move waits for it to close.
      return windowOpen(ctx) ? holdMove(ctx, move, runSeatMove, scratch) : runSeatMove(ctx, move);
    case 'callBlitz':
      return callBlitz(ctx, move);
    case 'slam':
      return claim(ctx, move);
  }
}

/** The time contract checks every move passes before its own rules run (AC-13, AC-16). */
function precheck(state: MatchState, move: Move): ErrorCode | null {
  if (state.phase === 'over') return 'MATCH_OVER';
  if (move.type === 'slam' && !state.rules.twists.slamIn) return 'TWIST_DISABLED';
  if (move.type === 'firePower' && !state.rules.twists.meter) return 'TWIST_DISABLED';
  if (typeof move.at !== 'number' || !Number.isFinite(move.at)) return 'STALE_TIME';
  const deadline = nextDeadline(state);
  if (move.type === 'tick') return move.at === deadline ? null : 'BAD_TICK';
  // A slam claim is checked against its window instead, even below `now` (AC-13, AC-22).
  if (move.at < state.now && move.type !== 'slam') return 'STALE_TIME';
  if (deadline !== null && move.at >= deadline) return 'DEADLINE_PENDING';
  if (state.turn.stage === 'awaitingSettle' && !ALLOWED_UNSETTLED.has(move.type)) {
    return 'NOT_SETTLED';
  }
  return null;
}

const MOVE_TYPES = new Set<string>([
  'play',
  'draw',
  'keep',
  'callBlitz',
  'slam',
  'firePower',
  'settle',
  'tick',
]);

export function apply(state: MatchState, move: Move): ApplyResult {
  if (!move || !MOVE_TYPES.has(move.type)) {
    // A malformed move object is a programmer error in the runner, not a player mistake.
    throw new TypeError(`apply: unknown move ${JSON.stringify(move)}`);
  }
  const pre = precheck(state, move);
  if (pre) return { ok: false, error: pre, state };

  const draft = cloneState(state);
  const ctx: Ctx = { state: draft, events: [], at: move.at };
  // Rules see the previous `now` (settle measures its delay from it); time advances after.
  const error = dispatch(ctx, move);
  if (error) return { ok: false, error, state };
  draft.now = Math.max(draft.now, move.at);
  return { ok: true, state: draft, events: ctx.events };
}
