// Starter bot (spec 0004, AC-11): a plain seeded policy. Since #6 (spec 0005, AC-15) the
// runner no longer uses it: it stays as the casual player stand in for the arena tests.
// Pure: it imports only the engine and matches its `Policy` type, so `simulate` runs it.

import { cardOf, COLORS, legalPlays, nextFloat, randInt } from '../engine';
import type { CardId, Color, MoveIntent, PlayerView, PlayMove, Policy, RngState } from '../engine';
import { mostHeldColor } from './hand';

export { mostHeldColor };

/** Plays from a 2 card hand miss BLITZ! when the roll lands under this (20% of the time). */
export const STARTER_BLITZ_MISS = 0.2;
export const STARTER_THINK_MIN_MS = 500;
export const STARTER_THINK_MAX_MS = 1200;

/** RNG draws in the fixed order: card pick (by the caller), then color, then the BLITZ! roll. */
function playIntent(v: PlayerView, card: CardId, rng: RngState): MoveIntent {
  const intent: Omit<PlayMove, 'at'> = { type: 'play', seat: v.seat, cards: [card] };
  const face = cardOf(card).face;
  if (face === 'wild' || face === 'wild4') {
    const rest = v.hand.filter((id) => id !== card);
    intent.color = mostHeldColor(rest) ?? (COLORS[randInt(rng, COLORS.length)] as Color);
  }
  if (v.hand.length === 2) intent.blitz = nextFloat(rng) >= STARTER_BLITZ_MISS;
  return intent;
}

/**
 * Acts only on its own turn once it settled. In `choose` it plays a seeded random playable
 * card (only answers are listed while a stack is aimed at it) and draws only when nothing is
 * playable. In `drawnDecision` it always plays the drawn card. It never sends `callBlitz`.
 */
export const starterPolicy: Policy = (v, rng) => {
  if (v.current !== v.seat || v.phase !== 'playing') return null;
  const stage = v.turn.stage;
  if (stage !== 'choose' && stage !== 'drawnDecision') return null;
  const legal = legalPlays(v);
  if (stage === 'drawnDecision') {
    const [drawn] = legal.playable;
    return drawn === undefined ? { type: 'keep', seat: v.seat } : playIntent(v, drawn, rng);
  }
  if (legal.playable.length === 0) return { type: 'draw', seat: v.seat };
  const card = legal.playable[randInt(rng, legal.playable.length)] as CardId;
  return playIntent(v, card, rng);
};

/** How long a starter bot "thinks" before its move: 500 to 1200 ms, from its own stream. */
export function starterThinkMs(rng: RngState): number {
  return STARTER_THINK_MIN_MS + randInt(rng, STARTER_THINK_MAX_MS - STARTER_THINK_MIN_MS + 1);
}
