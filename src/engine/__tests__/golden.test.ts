// Golden Classic replay (spec 0007 AC-1). `support/golden/classic-replay.json` holds three
// classic matches (2, 3 and 4 seats) recorded with the engine before #8 changed any rule:
// each setup, every move, and the final state and events. Replaying the moves today must
// give the very same result. The only expected difference is `engineVersion`, which #8
// bumped on purpose; the test swaps it back before comparing.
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

/** Puts the recorded engine version back, so only rule outcomes are compared. */
function asRecorded<T>(value: T): T {
  return JSON.parse(
    JSON.stringify(value).replaceAll(
      `"engineVersion":${ENGINE_VERSION}`,
      `"engineVersion":${RECORDED}`,
    ),
  ) as T;
}

describe('golden Classic replay (spec 0007 AC-1)', () => {
  it('was recorded with an older engine version', () => {
    expect(RECORDED).toBe(1);
    expect(ENGINE_VERSION).toBe(RECORDED + 1);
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
