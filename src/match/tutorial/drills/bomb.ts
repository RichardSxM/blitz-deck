// Bomb (spec 0013 AC-4, Drill table): Pixel lights it on you, you pass it on with any play, Nova
// passes it to Pixel, and it blows on Pixel. 3 seats so it can land on someone else; an 8 s
// fuse; no Skip, Reverse or power in any hand. It blowing on you restarts the scene.

import { cardId } from '../cards';
import { DRILL_THINK_MS } from '../constants';
import type { Drill } from '../types';
import { handCards, say, WAITS, watch } from './shared';

const A4 = cardId(4, 'a');
const BOMB = cardId('bomb', null);
// Three of yours play on a4.
const A6 = cardId(6, 'a');
const C4 = cardId(4, 'c');
const A9 = cardId(9, 'a');
const D2 = cardId(2, 'd');
const YOURS = [A6, C4, A9, D2];
// Nova passes it on with a Wild, so it plays on whichever card you chose.
const NOVA_WILD = cardId('wild', null);

export const bomb: Drill = {
  id: 'bomb',
  name: 'The Bomb',
  scenes: [
    {
      seats: 3,
      lineup: ['nova', 'pixel'],
      characters: [null, null, null],
      seed: 1306,
      setup: {
        deal: {
          hands: [
            [...YOURS, cardId(8, 'b')],
            [NOVA_WILD, cardId(6, 'b'), cardId(1, 'c'), cardId(7, 'd'), cardId(9, 'b')],
            [BOMB, cardId(3, 'c'), cardId(5, 'd'), cardId(8, 'c'), cardId(2, 'b')],
          ],
          start: A4,
          drawTop: [],
          first: 2,
        },
        script: {
          1: [{ play: [NOVA_WILD], color: 'b' }, ...WAITS],
          2: [{ play: [BOMB] }, ...WAITS],
        },
        twists: { bomb: true },
        fuseMs: 8000,
        thinkMs: DRILL_THINK_MS,
      },
      steps: [
        watch('lit', 'bombLit', (e) => e.type === 'bombLit' && e.holder === 0),
        say('on-you', "The bomb's on you! Play any card to pass it.", 'bomb-token'),
        {
          id: 'pass',
          line: null,
          target: handCards([A6, C4, A9]),
          allow: { cards: YOURS },
          goal: { type: 'bombPassed', where: (e) => e.type === 'bombPassed' && e.from === 0 },
          hold: false,
          do: [{ tap: A6 }],
        },
        watch('nova-pass', 'bombPassed', (e) => e.type === 'bombPassed' && e.from === 1),
        {
          id: 'digits',
          line: 'Watch the digits. At zero it blows.',
          target: 'bomb-token',
          allow: {},
          goal: { type: 'bombExploded', where: (e) => e.type === 'bombExploded' && e.holder === 2 },
          hold: false,
          do: [],
        },
        say('boom', "Boom! Pixel draws 4. Don't be the one holding it.", 'rival-chip:2'),
      ],
      fail: {
        // Blowing on you, or on Nova when you pass it in the fuse's last moments, restarts the
        // scene: only Pixel holding it at zero is the lesson's end.
        events: [
          { type: 'bombExploded', where: (e) => e.type === 'bombExploded' && e.holder !== 2 },
        ],
        line: 'Boom! Pass it faster next time.',
      },
    },
  ],
};
