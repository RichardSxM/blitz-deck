// Shot Clock (spec 0013 AC-4, Drill table): watch Nova's ring run out (she draws and loses her
// turn), then play before yours does. The real 6 s turn; your timeout restarts the scene.

import { cardId } from '../cards';
import { DRILL_THINK_MS } from '../constants';
import type { Drill } from '../types';
import { bySeat, handCards, say, WAITS, watch } from './shared';

const B3 = cardId(3, 'b');
// Three of yours play on b3; a1 does not, so you still have to look.
const B5 = cardId(5, 'b');
const B8 = cardId(8, 'b');
const D3 = cardId(3, 'd');
const A1 = cardId(1, 'a');
const YOURS = [B5, B8, D3, A1];

export const clock: Drill = {
  id: 'clock',
  name: 'Shot Clock',
  scenes: [
    {
      seats: 2,
      lineup: ['nova'],
      characters: [null, null],
      seed: 1305,
      setup: {
        deal: {
          hands: [
            [...YOURS, cardId(7, 'c')],
            [cardId(4, 'a'), cardId(9, 'c'), cardId(2, 'd'), cardId(6, 'a'), cardId(1, 'c')],
          ],
          start: B3,
          drawTop: [],
          first: 1,
        },
        // Nova waits out her clock, then waits again as the scene ends.
        script: { 1: [...WAITS] },
        twists: { shotClock: true },
        turnMs: 6000,
        thinkMs: DRILL_THINK_MS,
      },
      steps: [
        say('mine', 'Every turn has a shot clock. Watch mine.', 'shot-clock:1'),
        watch('nova-timeout', 'timeout', bySeat(1)),
        say('times-up', "Time's up! I draw a card and lose my turn.", 'rival-chip:1'),
        {
          id: 'your-turn',
          line: 'Your turn. Play before your ring runs out.',
          target: handCards([B5, B8, D3]),
          allow: { cards: YOURS },
          goal: { type: 'cardsPlayed', where: bySeat(0) },
          hold: false,
          do: [{ tap: B5 }],
        },
      ],
      fail: {
        events: [{ type: 'timeout', where: bySeat(0) }],
        line: 'Out of time. Try again, a bit quicker.',
      },
    },
  ],
};
