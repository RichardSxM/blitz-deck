// Card ids for drill content (spec 0013 AC-1): found by face and color in the real deck, so no
// raw id is ever hand typed.

import { cardOf, deckFor, resolveRules } from '@/engine';
import type { CardId, Color, Face } from '@/engine';

/** The full deck, bombs included, so one helper serves every drill. */
const DECK = deckFor(resolveRules('classic', { twists: { bomb: true } }));

/**
 * The id of the `copy`th card with this face and color (`null` color for Wild, Wild +4 and
 * Bomb). Throws when the deck has no such card (a content bug).
 */
export function cardId(face: Face, color: Color | null, copy = 0): CardId {
  const matches = DECK.filter((id) => {
    const card = cardOf(id);
    return card.face === face && card.color === color;
  });
  const id = matches[copy];
  if (id === undefined) {
    throw new RangeError(`cardId: no ${String(face)} ${String(color)} copy ${copy} in the deck`);
  }
  return id;
}
