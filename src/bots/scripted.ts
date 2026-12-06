// Scripted bots for the tutorial (spec 0013 AC-2): a seat plays exactly the moves its drill
// lists, in order, so every lesson happens for sure. Pure, like every other policy.

import { cardOf, legalPlays } from '../engine';
import type { CardId, Color, MoveIntent, PlayerView, PowerArgs, Seat } from '../engine';
import type { BotPolicy } from './types';

/** One scripted turn decision. Plain JSON. */
export type ScriptedTurn =
  | { play: CardId[]; color?: Color; blitz?: true }
  /**
   * Draws. With `keep`, a playable drawn card is kept in the same entry. If the drawn card is
   * not playable there is no keep decision: the keep is dropped and the next entry plays as
   * written (nothing shifts). Only script `keep` after a draw the deal makes playable.
   */
  | { draw: true; keep?: true }
  /** Fires the power; the same turn's next decision takes the following entry. */
  | { fire: PowerArgs | null }
  /** Passes: the runner queues nothing until this seat's next turn. */
  | { wait: true };

function needsColor(id: CardId): boolean {
  const face = cardOf(id).face;
  return face === 'wild' || face === 'wild4';
}

/** The used up fallback: the first legal play, else draw, else keep. */
function fallback(v: PlayerView): MoveIntent | null {
  const hints = legalPlays(v);
  const card = hints.playable[0];
  if (card !== undefined) {
    const intent: MoveIntent = { type: 'play', seat: v.seat, cards: [card] };
    if (needsColor(card)) intent.color = v.activeColor;
    return intent;
  }
  if (hints.canDraw) return { type: 'draw', seat: v.seat };
  if (hints.canKeep) return { type: 'keep', seat: v.seat };
  return null;
}

function toIntent(turn: ScriptedTurn, seat: Seat): MoveIntent | null {
  if ('play' in turn) {
    const intent: MoveIntent = { type: 'play', seat, cards: [...turn.play] };
    if (turn.color !== undefined) intent.color = turn.color;
    if (turn.blitz) intent.blitz = true;
    return intent;
  }
  if ('draw' in turn) return { type: 'draw', seat };
  if ('fire' in turn) {
    return turn.fire === null
      ? { type: 'firePower', seat }
      : { type: 'firePower', seat, args: turn.fire };
  }
  return null;
}

/**
 * A policy that returns the next unused entry each time the runner asks for a turn decision.
 * One counter per seat. When the list runs out it falls back to the first legal play (else a
 * draw) and calls `onRanOut` once, so the runner can leave a breadcrumb. Never slams and never
 * calls BLITZ! late (the runner rolls neither for a drill).
 */
export function scriptedPolicy(
  turns: readonly ScriptedTurn[],
  onRanOut?: (seat: Seat) => void,
): BotPolicy {
  const next = new Map<Seat, number>();
  const keepPending = new Set<Seat>();
  const ranOut = new Set<Seat>();
  return (v) => {
    const seat = v.seat;
    if (keepPending.has(seat)) {
      keepPending.delete(seat);
      if (v.turn.stage === 'drawnDecision') return { type: 'keep', seat };
    }
    const i = next.get(seat) ?? 0;
    const turn = turns[i];
    if (turn === undefined) {
      if (!ranOut.has(seat)) {
        ranOut.add(seat);
        onRanOut?.(seat);
      }
      return fallback(v);
    }
    next.set(seat, i + 1);
    if ('draw' in turn && turn.keep) keepPending.add(seat);
    return toIntent(turn, seat);
  };
}
