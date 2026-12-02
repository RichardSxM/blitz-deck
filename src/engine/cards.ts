// The fixed card table (spec 0002, Data model sketch). Ids never change between rulesets.

import type { ActionFace, Card, CardId, Color, NumberFace, Ruleset } from './types';

export const COLORS: readonly Color[] = ['a', 'b', 'c', 'd'];
const ACTIONS: readonly ActionFace[] = ['skip', 'reverse', 'draw2'];

/** Cards in the classic deck (ids 0 to 103). */
export const CLASSIC_DECK_SIZE = 104;
/** All ids, including the two Bombs (104, 105). */
export const CARD_COUNT = 106;

function buildTable(): readonly Card[] {
  const table: Card[] = [];
  COLORS.forEach((color, c) => {
    for (let face = 1; face <= 9; face++) {
      for (let copy = 0; copy < 2; copy++) {
        const id = c * 18 + (face - 1) * 2 + copy;
        table[id] = { id, color, face: face as NumberFace, points: face };
      }
    }
  });
  COLORS.forEach((color, c) => {
    ACTIONS.forEach((face, a) => {
      for (let copy = 0; copy < 2; copy++) {
        const id = 72 + c * 6 + a * 2 + copy;
        table[id] = { id, color, face, points: 10 };
      }
    });
  });
  for (let i = 0; i < 4; i++) table[96 + i] = { id: 96 + i, color: null, face: 'wild', points: 20 };
  for (let i = 0; i < 4; i++)
    table[100 + i] = { id: 100 + i, color: null, face: 'wild4', points: 20 };
  for (let i = 0; i < 2; i++)
    table[104 + i] = { id: 104 + i, color: null, face: 'bomb', points: 20 };
  return Object.freeze(table.map((card) => Object.freeze(card)));
}

const TABLE = buildTable();

export function isCardId(value: unknown): value is CardId {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < CARD_COUNT;
}

/** The static card for an id. Throws on an id outside the table (a programmer error). */
export function cardOf(id: CardId): Card {
  const card = TABLE[id];
  if (!card) throw new RangeError(`cardOf: unknown card id ${id}`);
  return card;
}

export function isColor(value: unknown): value is Color {
  return value === 'a' || value === 'b' || value === 'c' || value === 'd';
}

export function isNumberCard(card: Card): boolean {
  return typeof card.face === 'number';
}

/** Wild or Wild +4: the play must carry a chosen color. */
export function needsColor(card: Card): boolean {
  return card.face === 'wild' || card.face === 'wild4';
}

/** The deck for a ruleset, in id order (104 cards, or 106 with the bomb twist). */
export function deckFor(rules: Ruleset): CardId[] {
  const size = rules.twists.bomb ? CARD_COUNT : CLASSIC_DECK_SIZE;
  return Array.from({ length: size }, (_, id) => id);
}

export function handPoints(hand: readonly CardId[]): number {
  return hand.reduce((sum, id) => sum + cardOf(id).points, 0);
}
