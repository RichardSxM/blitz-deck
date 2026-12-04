// Shot Clock (spec 0010 AC-4): bots never time out. Their longest possible decision delay fits
// inside the shortest clock, and the arena treats any timeout as a failure.

import { resolveRules } from '../../engine';
import { playArena } from '../arena';
import { starterPolicy, STARTER_THINK_MAX_MS } from '../starter';
import { STYLES, THINK } from '../tuning';

describe('bots and the Shot Clock (spec 0010 AC-4)', () => {
  it("every bot's longest decision delay is below the drawn decision clock", () => {
    const rules = resolveRules('blitz');
    const longest = Math.max(...Object.values(STYLES).map((style) => style.thinkMs[1]));
    const worst = longest + THINK.perExtraCandidateMs * THINK.maxExtraCandidates;
    expect(worst).toBe(2100);
    expect(worst).toBeLessThan(rules.drawDecisionMs);
    expect(STARTER_THINK_MAX_MS).toBeLessThan(rules.drawDecisionMs);
    // The drawn decision is the shorter clock, so the turn clock holds too.
    expect(rules.drawDecisionMs).toBeLessThan(rules.turnMs);
  });

  it('the arena fails a match in which a seat times out', () => {
    expect(() =>
      playArena({
        seed: 3,
        seats: 2,
        seatPolicies: [starterPolicy, starterPolicy],
        think: () => 7000,
        lateCall: () => null,
        twists: { shotClock: true },
      }),
    ).toThrow(/timed out \(choose\)/);
  });
});
