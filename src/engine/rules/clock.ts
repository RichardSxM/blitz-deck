// Twist slot: Shot Clock (spec 0002 AC-21; built by #11, spec 0010 AC-1).
// Owns the turn and drawn decision deadlines set at `settle`, and tick step 4 (timeouts).

import { emit, seatOf, type Ctx } from './context';
import { drawCards, takePenalty } from './piles';
import { bounceStack } from './powers/shield';
import { passTurn } from './turns';
import type { TwistSlot } from './twists';

export const clock: TwistSlot = { twist: 'shotClock', feature: '#11', acs: 'AC-21', built: true };

/**
 * `settle` starts the clock for the stage it just moved to: `turnMs` for `choose`,
 * `drawDecisionMs` for `drawnDecision`. With the clock off the deadline stays null.
 */
export function timeTurn(ctx: Ctx): void {
  const s = ctx.state;
  if (!s.rules.twists.shotClock) return;
  if (s.turn.stage === 'choose') s.turn.deadline = ctx.at + s.rules.turnMs;
  else if (s.turn.stage === 'drawnDecision') s.turn.deadline = ctx.at + s.rules.drawDecisionMs;
}

/**
 * Tick step 4: the current seat ran out of time. In `choose` it takes the pending stack (a
 * normal take, so a shield bounces it) or else draws 1, and the timeout counts in its stats.
 * In `drawnDecision` it keeps the drawn card exactly as `keep` does, with no stat. Either way
 * the turn passes. An earlier step that ended the turn cleared the deadline, so nothing runs.
 */
export function timeOut(ctx: Ctx): void {
  const s = ctx.state;
  if (s.phase !== 'playing' || s.turn.deadline !== ctx.at) return;
  const seat = s.current;
  const stage = s.turn.stage;
  if (stage === 'awaitingSettle') return;
  emit(ctx, { type: 'timeout', seat, stage });
  if (stage === 'choose') {
    seatOf(s, seat).stats.timeouts += 1;
    if (s.penalty) {
      if (!bounceStack(ctx, seat)) takePenalty(ctx, seat);
    } else {
      drawCards(ctx, seat, 1, 'timeout');
    }
  }
  passTurn(ctx);
}
