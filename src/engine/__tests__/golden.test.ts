// Golden Classic replay (spec 0007 AC-1). `support/golden/classic-replay.json` holds three
// classic matches (2, 3 and 4 seats) recorded with the engine before #8 changed any rule:
// each setup, every move, and the final state and events. Replaying the moves today must
// give the very same result. The only expected differences are `engineVersion`, which #8,
// #9 and #10 bumped on purpose, and the seat fields #9 added (`frozen`, `shield`), which a Classic
// seat always holds at false and 0. The test puts both back as recorded before comparing.
// Any other difference fails.
//
// Never re-record this file to make the test pass: a failure means classic play changed.

import { apply } from '../apply';
import { createMatch } from '../create';
import type { EngineEvent, MatchState, Move, Setup } from '../types';
import { ENGINE_VERSION } from '../version';
import golden from './support/golden/classic-replay.json';

interface GoldenMatch {
  setup: Setup;
  moves: Move[];
  finalState: MatchState;
  events: EngineEvent[];
}

const RECORDED = golden.recordedWithEngineVersion;
const matches = golden.matches as unknown as GoldenMatch[];

/**
 * Puts the recorded engine version back and drops the #9 seat fields, so only rule outcomes
 * are compared. A Classic seat must hold them at their neutral values (spec 0008 AC-1).
 */
function asRecorded<T>(value: T): T {
  const json = JSON.stringify(value, (key, v: unknown) => {
    if (key === 'frozen') {
      expect(v).toBe(false);
      return undefined;
    }
    if (key === 'shield') {
      expect(v).toBe(0);
      return undefined;
    }
    return v;
  });
  return JSON.parse(
    json.replaceAll(`"engineVersion":${ENGINE_VERSION}`, `"engineVersion":${RECORDED}`),
  ) as T;
}

describe('golden Classic replay (spec 0007 AC-1)', () => {
  it('was recorded with an older engine version', () => {
    expect(RECORDED).toBe(1);
    // #8 made it 2 (spec 0007 AC-1), #9 made it 3 (spec 0008 AC-1), #10 made it 4 (spec 0009
    // AC-1), #11 made it 5 (spec 0010 AC-1), #12 made it 6 (spec 0011 AC-1), #14 made it 7
    // (spec 0013 AC-1).
    expect(ENGINE_VERSION).toBe(RECORDED + 6);
  });

  it.each(matches.map((m) => [m.setup.rules.seats, m] as const))(
    'replays the %i seat match move for move',
    (_seats, match) => {
      expect(Object.values(match.setup.rules.twists).every((on) => !on)).toBe(true);
      const created = createMatch(match.setup);
      let state = created.state;
      const events: EngineEvent[] = [...created.events];
      match.moves.forEach((move, i) => {
        const r = apply(state, move);
        if (!r.ok) throw new Error(`move ${i} (${move.type}) rejected with ${r.error}`);
        state = r.state;
        events.push(...r.events);
      });
      expect(asRecorded(state)).toEqual(match.finalState);
      expect(asRecorded(events)).toEqual(match.events);
    },
  );
});
