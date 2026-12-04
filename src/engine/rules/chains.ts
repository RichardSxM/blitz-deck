// Twist slot: Combo chains (AC-19, built by #8).
// Owns run and set validation for plays of 2 or more cards. `apply` (classic.ts) and
// `chainNext` (view.ts) both use `isChainShape`, so hints always agree with the rules (AC-18).

import { cardOf } from '../cards';
import type { Card, CardId } from '../types';
import type { TwistSlot } from './twists';

export const chains: TwistSlot = { twist: 'chains', feature: '#8', acs: 'AC-19', built: true };

/**
 * A run: number cards, all one color, consecutive and strictly up or strictly down. Numbers
 * stop at 9 and start at 1, so there is no wrap from 9 to 1.
 */
function isRun(cards: readonly Card[]): boolean {
  const [first, second] = cards;
  if (!first || !second || typeof first.face !== 'number' || typeof second.face !== 'number') {
    return false;
  }
  const start = first.face;
  const step = second.face - start;
  if (step !== 1 && step !== -1) return false;
  return cards.every(
    (c, i) => typeof c.face === 'number' && c.color === first.color && c.face === start + step * i,
  );
}

/** A set: all the same number in any colors, or all the same colored action type in any colors. */
function isSet(cards: readonly Card[]): boolean {
  const first = cards[0];
  if (!first) return false;
  return cards.every((c) => c.face === first.face);
}

/**
 * Whether `ids` (2 or more cards, in play order) form a run or a set. Wild, Wild +4 and Bomb
 * never chain. This checks the shape only: matching the first card and answering a
 * penalty are checked by the caller like any single play.
 */
export function isChainShape(ids: readonly CardId[]): boolean {
  if (ids.length < 2) return false;
  const cards = ids.map(cardOf);
  if (cards.some((c) => c.color === null)) return false;
  return isRun(cards) || isSet(cards);
}
