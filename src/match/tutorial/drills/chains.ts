// Chains (spec 0013 AC-4, Drill table): slide a 3 card run, the meter fills, fire Freeze on Nova,
// play on (firing keeps your turn), then watch Nova lose her turn. You are Frostbyte; Nova has
// no character. Chains and the meter only, no timers, so held steps only pause Nova.
//
// Differs from the Drill table: "Meter full" holds (Nova would otherwise play under the line
// and the "Nova plays" step would miss it), and the frozen beat is a watch step plus a held
// line, because the skip lands in the same batch as your play.

import { cardId } from '../cards';
import { DRILL_THINK_MS } from '../constants';
import type { Drill } from '../types';
import { bySeat, handCards, say, WAITS, watch } from './shared';

const A2 = cardId(2, 'a');
// Your hand: the run, the card you play after firing, and three you keep.
const A3 = cardId(3, 'a');
const A4 = cardId(4, 'a');
const A5 = cardId(5, 'a');
const D8 = cardId(8, 'd');
const B2 = cardId(2, 'b');
const C7 = cardId(7, 'c');
const B9 = cardId(9, 'b');
// Nova: one play, the rest number cards she never needs.
const A8 = cardId(8, 'a');
const B4 = cardId(4, 'b');
const C1 = cardId(1, 'c');
const D6 = cardId(6, 'd');
const B5 = cardId(5, 'b');

export const chains: Drill = {
  id: 'chains',
  name: 'Chains and powers',
  scenes: [
    {
      seats: 2,
      lineup: ['nova'],
      characters: ['frostbyte', null],
      seed: 1302,
      setup: {
        deal: {
          hands: [
            [A3, A4, A5, D8, B2, C7, B9],
            [A8, B4, C1, D6, B5],
          ],
          start: A2,
          drawTop: [],
          first: 0,
          meters: [3, 0],
        },
        script: { 1: [{ play: [A8] }, ...WAITS] },
        twists: { chains: true, meter: true },
        thinkMs: DRILL_THINK_MS,
      },
      steps: [
        {
          id: 'chain',
          line: 'Same color, numbers in a row? Slide across them all.',
          target: handCards([A3, A4, A5]),
          allow: { chain: [A3, A4, A5] },
          goal: {
            type: 'cardsPlayed',
            where: (e) => e.type === 'cardsPlayed' && e.seat === 0 && e.cards.length === 3,
          },
          hold: false,
          do: [{ chain: [A3, A4, A5] }],
          nudge: 'Slide across all three glowing cards.',
        },
        say('meter', 'Chains fill your Blitz Meter. Yours is full!', 'blitz-meter'),
        watch('nova-1', 'cardsPlayed', bySeat(1)),
        {
          id: 'fire',
          line: 'Fire your power. Freeze me!',
          target: 'fire-power',
          aimTarget: 'rival-chip:1',
          allow: { fire: { target: 1 } },
          goal: { type: 'powerFired', where: bySeat(0) },
          hold: false,
          do: [{ fire: { target: 1 } }],
        },
        {
          id: 'play-on',
          line: 'Powers are free. Now play a card.',
          target: `hand-card:${D8}`,
          allow: { cards: [D8] },
          goal: { type: 'cardsPlayed', where: bySeat(0) },
          hold: false,
          do: [{ tap: D8 }],
        },
        watch('skipped', 'turnSkipped', (e) => e.type === 'turnSkipped' && e.seat === 1),
        say('frozen', 'Brr. Frozen players lose their next turn.', 'rival-chip:1'),
      ],
    },
  ],
};
