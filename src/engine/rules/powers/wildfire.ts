// Wildfire (Ember, spec 0008 AC-4): burns 1 or 2 cards of the active color from your hand,
// tucking them under the top card. Always leaves at least 2 cards, so the play that may follow
// can never go out.

import { cardOf } from '../../cards';
import type { CardId } from '../../types';
import { seatOf } from '../context';
import { handChanged, removeFromHand } from '../hands';
import { hasExactKeys, type Power, type PowerInput } from './power';

/** Cards that must stay in hand after a burn. */
const KEEP = 2;
const MAX_BURN = 2;

/** How many cards may burn at once from a hand this size. */
export function burnLimit(handSize: number): number {
  return Math.max(0, Math.min(MAX_BURN, handSize - KEEP));
}

export const wildfire: Power = {
  block: 'noCards',
  targets: () => [],
  burnable: (input: PowerInput) =>
    burnLimit(input.hand.length) === 0
      ? []
      : input.hand.filter((id) => cardOf(id).color === input.activeColor),
  canFire: (input) => wildfire.burnable(input).length > 0,
  argsOk(input, args) {
    if (!hasExactKeys(args, ['cards'])) return false;
    const cards = args.cards;
    if (!Array.isArray(cards)) return false;
    if (cards.length < 1 || cards.length > burnLimit(input.hand.length)) return false;
    if (new Set(cards).size !== cards.length) return false;
    const burnable = wildfire.burnable(input);
    return cards.every((id) => burnable.includes(id as CardId));
  },
  fire(ctx, seat, args) {
    const s = ctx.state;
    const cards = (args as { cards: CardId[] }).cards;
    const hand = seatOf(s, seat).hand;
    for (const id of cards) removeFromHand(hand, id);
    handChanged(s, seat);
    // Under the top card, so the top and the active color stay. The last arg sits nearest the top.
    s.discard.splice(s.discard.length - 1, 0, ...cards);
  },
};
