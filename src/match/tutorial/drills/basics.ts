// Basics (spec 0013 AC-4, Drill table): match by color, by number, a Wild with its color, draw
// when nothing matches, then BLITZ! and going out. Classic, 2 seats, you first, no timers, so
// no step holds. The Wild comes before the draw so "nothing matches" is true when it shows
// (an engineer approved swap of the Drill table's steps 6 and 8, same lines).

import { cardId } from '../cards';
import { DRILL_THINK_MS } from '../constants';
import type { Drill, Step } from '../types';

// Your hand: a color match, a number match, the Wild, and the card you keep for BLITZ!.
const A3 = cardId(3, 'a');
const A7 = cardId(7, 'a');
const B5 = cardId(5, 'b');
const WILD = cardId('wild', null);
const D4 = cardId(4, 'd');
// The card you draw: it matches nothing, so the turn passes.
const D9 = cardId(9, 'd');
// Nova's plays, in order, plus two she keeps.
const A5 = cardId(5, 'a');
const B8 = cardId(8, 'b');
const C2 = cardId(2, 'c');
const C4 = cardId(4, 'c');
const D6 = cardId(6, 'd');
const B1 = cardId(1, 'b');
const A9 = cardId(9, 'a');

const novaPlays = (id: string): Step => ({
  id,
  line: null,
  target: null,
  allow: {},
  goal: { type: 'cardsPlayed', where: (e) => e.type === 'cardsPlayed' && e.seat === 1 },
  hold: false,
  do: [],
});

const yourPlay = (e: { type: string; seat?: number }) => e.type === 'cardsPlayed' && e.seat === 0;

export const basics: Drill = {
  id: 'basics',
  name: 'Basics',
  scenes: [
    {
      seats: 2,
      lineup: ['nova'],
      characters: [null, null],
      seed: 1301,
      setup: {
        deal: {
          hands: [
            [A7, B5, WILD, D4],
            [A5, B8, C2, C4, D6, B1, A9],
          ],
          start: A3,
          drawTop: [D9],
          first: 0,
        },
        script: {
          1: [{ play: [A5] }, { play: [B8] }, { play: [C2] }, { play: [C4] }, { play: [D6] }],
        },
        twists: {},
        thinkMs: DRILL_THINK_MS,
      },
      steps: [
        {
          id: 'intro',
          line: "Hi, I'm Nova. Let's get you playing fast.",
          target: null,
          allow: {},
          goal: 'next',
          hold: false,
          do: [{ next: true }],
        },
        {
          id: 'color',
          line: "Match the top card's color. Tap this one.",
          target: `hand-card:${A7}`,
          allow: { cards: [A7] },
          goal: { type: 'cardsPlayed', where: yourPlay },
          hold: false,
          do: [{ tap: A7 }],
        },
        novaPlays('nova-1'),
        {
          id: 'number',
          line: 'Same number works too, any color.',
          target: `hand-card:${B5}`,
          allow: { cards: [B5] },
          goal: { type: 'cardsPlayed', where: yourPlay },
          hold: false,
          do: [{ tap: B5 }],
        },
        novaPlays('nova-2'),
        {
          id: 'wild',
          line: 'Wilds go on anything. Then pick a color.',
          target: `hand-card:${WILD}`,
          allow: { cards: [WILD], colors: ['c'], cancel: true },
          goal: { type: 'cardsPlayed', where: yourPlay },
          hold: false,
          do: [{ tap: WILD }, { color: 'c' }],
        },
        novaPlays('nova-3'),
        {
          id: 'draw',
          line: 'Nothing matches? Tap the deck to draw.',
          target: 'draw-pile',
          allow: { draw: true },
          goal: { type: 'cardDrawn', where: (e) => e.type === 'cardDrawn' && e.seat === 0 },
          hold: false,
          do: [{ draw: true }],
        },
        novaPlays('nova-4'),
        {
          id: 'blitz',
          line: 'Two cards left. Tap BLITZ! to call your last card.',
          target: 'blitz-button',
          allow: { blitz: true },
          goal: { input: 'blitz' },
          hold: false,
          do: [{ blitz: true }],
        },
        {
          id: 'second-last',
          line: 'Now play this one.',
          target: `hand-card:${D4}`,
          allow: { cards: [D4] },
          goal: { type: 'blitzCalled', where: (e) => e.type === 'blitzCalled' && e.seat === 0 },
          hold: false,
          do: [{ tap: D4 }],
        },
        novaPlays('nova-5'),
        {
          id: 'last',
          line: 'Play your last card to win.',
          target: `hand-card:${D9}`,
          allow: { cards: [D9] },
          goal: { type: 'matchOver' },
          hold: false,
          do: [{ tap: D9 }],
        },
      ],
    },
  ],
};
