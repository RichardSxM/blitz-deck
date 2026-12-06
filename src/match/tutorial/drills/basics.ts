// Basics (spec 0013 AC-4, Drill table): match by color, a Wild with its color, draw when nothing
// matches, match by number, then BLITZ! and going out. Classic, 2 seats, you first, no timers, so
// no step holds.
//
// Order (engineer approved, 2026-12-06, differs from the Drill table): the Wild comes before the
// draw, so "nothing matches" is true when it shows, and the number match comes after the draw,
// so your hand goes 4, 3, 2, 3, 2 and never reaches 1 card (which opens a real BLITZ! window)
// before the BLITZ! lesson. You pick any color for your Wild; Nova answers with her own Wild
// and sets the color, so the rest of the drill is the same whichever you picked.

import { COLORS } from '@/engine';

import { cardId } from '../cards';
import { DRILL_THINK_MS } from '../constants';
import type { Drill, Step } from '../types';

const A3 = cardId(3, 'a');
// Your hand: a color match, the Wild, a number match, and the card you keep for BLITZ!.
const A7 = cardId(7, 'a');
const WILD = cardId('wild', null);
const B6 = cardId(6, 'b');
const D8 = cardId(8, 'd');
// The card you draw: it matches nothing, so the turn passes.
const D9 = cardId(9, 'd');
// Nova's plays, in order, plus two she keeps.
const A5 = cardId(5, 'a');
const NOVA_WILD = cardId('wild', null, 1);
const C6 = cardId(6, 'c');
const B8 = cardId(8, 'b');
const D2 = cardId(2, 'd');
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
            [A7, WILD, B6, D8],
            [A5, NOVA_WILD, C6, B8, D2, B1, A9],
          ],
          start: A3,
          drawTop: [D9],
          first: 0,
        },
        script: {
          1: [
            { play: [A5] },
            { play: [NOVA_WILD], color: 'c' },
            { play: [C6] },
            { play: [B8] },
            { play: [D2] },
          ],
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
          id: 'wild',
          line: 'Wilds go on anything. Then pick a color.',
          target: `hand-card:${WILD}`,
          allow: { cards: [WILD], colors: [...COLORS], cancel: true },
          goal: { type: 'cardsPlayed', where: yourPlay },
          hold: false,
          do: [{ tap: WILD }, { color: 'b' }],
        },
        novaPlays('nova-2'),
        {
          id: 'draw',
          line: 'Nothing matches? Tap the deck to draw.',
          target: 'draw-pile',
          allow: { draw: true },
          // Only your own draw counts, never a penalty.
          goal: {
            type: 'cardDrawn',
            where: (e) => e.type === 'cardDrawn' && e.seat === 0 && e.reason === 'draw',
          },
          hold: false,
          do: [{ draw: true }],
        },
        novaPlays('nova-3'),
        {
          id: 'number',
          line: 'Same number works too, any color.',
          target: `hand-card:${B6}`,
          allow: { cards: [B6] },
          goal: { type: 'cardsPlayed', where: yourPlay },
          hold: false,
          do: [{ tap: B6 }],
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
          target: `hand-card:${D8}`,
          allow: { cards: [D8] },
          goal: { type: 'blitzCalled', where: (e) => e.type === 'blitzCalled' && e.seat === 0 },
          hold: false,
          do: [{ tap: D8 }],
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
