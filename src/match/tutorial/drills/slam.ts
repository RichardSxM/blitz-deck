// Slam (spec 0013 AC-4, Drill table): Nova plays the exact twin of a card you hold. Scene A
// freezes the window so you can read and tap; scene B runs at real speed and fails back to its
// start if you miss. On a screen reader scene B holds like scene A (AC-16), so it never fails.

import { cardId } from '../cards';
import { DRILL_THINK_MS } from '../constants';
import type { Drill } from '../types';
import { bySeat, say, WAITS, watch } from './shared';

// Scene A: Nova's c5 lands on c3; you hold the other c5.
const C3 = cardId(3, 'c');
const NOVA_C5 = cardId(5, 'c');
const YOUR_C5 = cardId(5, 'c', 1);
// Scene B: Nova's d7 lands on d4; you hold the other d7.
const D4 = cardId(4, 'd');
const NOVA_D7 = cardId(7, 'd');
const YOUR_D7 = cardId(7, 'd', 1);

const twists = { slamIn: true } as const;

export const slam: Drill = {
  id: 'slam',
  name: 'Slams',
  scenes: [
    {
      seats: 2,
      lineup: ['nova'],
      characters: [null, null],
      seed: 1303,
      setup: {
        deal: {
          hands: [
            [YOUR_C5, cardId(7, 'a'), cardId(4, 'b'), cardId(9, 'd'), cardId(2, 'a')],
            [NOVA_C5, cardId(8, 'b'), cardId(2, 'd'), cardId(6, 'a'), cardId(1, 'b')],
          ],
          start: C3,
          drawTop: [],
          first: 1,
        },
        script: { 1: [{ play: [NOVA_C5] }, ...WAITS] },
        twists,
        thinkMs: DRILL_THINK_MS,
      },
      steps: [
        // The window opens at settle, in its own batch: the next step holds inside it.
        watch('nova-twin', 'slamWindowOpened', () => true),
        {
          id: 'claim',
          line: 'You hold its twin! Tap it now, even off turn.',
          target: `hand-card:${YOUR_C5}`,
          allow: { cards: [YOUR_C5], slam: true },
          // The screen reader's Slam action claims the same twin (AC-16), so it passes too.
          goal: { input: ['card', 'slam'] },
          hold: true,
          do: [{ tap: YOUR_C5 }],
        },
        watch('won', 'slamWon', bySeat(0)),
        say('steal', 'Slams steal the turn. Fastest tap wins.'),
      ],
    },
    {
      seats: 2,
      lineup: ['nova'],
      characters: [null, null],
      seed: 1304,
      setup: {
        deal: {
          hands: [
            [YOUR_D7, cardId(3, 'a'), cardId(8, 'c'), cardId(1, 'b'), cardId(6, 'c')],
            [NOVA_D7, cardId(5, 'b'), cardId(9, 'a'), cardId(2, 'c'), cardId(4, 'a')],
          ],
          start: D4,
          drawTop: [],
          first: 1,
        },
        script: { 1: [{ play: [NOVA_D7] }, ...WAITS] },
        twists,
        thinkMs: DRILL_THINK_MS,
      },
      steps: [
        say('ready', 'Now at real speed. Watch for the twin.'),
        {
          id: 'real-speed',
          line: null,
          target: `hand-card:${YOUR_D7}`,
          // Live before the twin lands, so a fast tap is never blocked by the gate.
          allow: { cards: [YOUR_D7], slam: true },
          goal: { type: 'slamWon', where: bySeat(0) },
          hold: false,
          do: [{ after: 'slamWindowOpened' }, { tap: YOUR_D7 }],
          screenReaderHoldOn: 'slamWindowOpened',
          nudge: 'Wait for my twin, then tap fast.',
        },
      ],
      fail: {
        events: [
          {
            type: 'slamWindowClosed',
            where: (e) => e.type === 'slamWindowClosed' && e.winner !== 0,
          },
        ],
        line: "Too slow! Let's go again.",
      },
    },
  ],
};
