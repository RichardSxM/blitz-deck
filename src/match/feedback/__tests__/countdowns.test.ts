// Spec 0012 AC-7: the 3, 2, 1 clock ticks on your turn and the 5 to 1 bomb ticks while you hold
// it, read from the active clock, and never on a null deadline, a null clock or a pause.
import { createMatch, resolveRules, view, type PlayerView } from '@/engine';
import type { MatchClock } from '@/stores/matchStore';

import { countdownsFor } from '../countdowns';

const CLOCK: MatchClock = { originMs: 0, pausedTotalMs: 0, pausedAtMs: null, offsetMs: 0 };

const BASE = (() => {
  const { state } = createMatch({ seed: 3, rules: resolveRules('classic', { seats: 4 }) });
  return view(state, 0);
})();

function at(partial: Partial<PlayerView>): PlayerView {
  return { ...BASE, phase: 'playing', ...partial };
}

const yourTurn = (deadline: number | null) => at({ current: 0, turn: { ...BASE.turn, deadline } });

describe('countdownsFor', () => {
  it('ticks the clock at 3, 2 and 1 s left on your turn', () => {
    const ticks = countdownsFor(yourTurn(10_000), CLOCK, 5000);
    expect(ticks.map((t) => [t.id, t.delayMs])).toEqual([
      ['clock.tick', 2000],
      ['clock.tick', 3000],
      ['clock.tick', 4000],
    ]);
  });

  it('only arms the seconds still to come', () => {
    const ticks = countdownsFor(yourTurn(10_000), CLOCK, 7500);
    expect(ticks.map((t) => t.delayMs)).toEqual([500, 1500]);
  });

  it('never ticks on a rival turn, a null deadline, a null clock, a pause or after the match', () => {
    expect(
      countdownsFor(at({ current: 1, turn: { ...BASE.turn, deadline: 10_000 } }), CLOCK, 0),
    ).toEqual([]);
    expect(countdownsFor(yourTurn(null), CLOCK, 0)).toEqual([]);
    expect(countdownsFor(yourTurn(10_000), null, 0)).toEqual([]);
    expect(countdownsFor(yourTurn(10_000), { ...CLOCK, pausedAtMs: 100 }, 0)).toEqual([]);
    expect(countdownsFor({ ...yourTurn(10_000), phase: 'over' }, CLOCK, 0)).toEqual([]);
    expect(countdownsFor(null, CLOCK, 0)).toEqual([]);
  });

  it('ticks the bomb at 5 to 1 s left while you hold it', () => {
    const v = at({ current: 1, bomb: { holder: 0, fuseMs: 18_000, explodesAt: 20_000 } });
    const ticks = countdownsFor(v, CLOCK, 10_000);
    expect(ticks.map((t) => [t.id, t.delayMs])).toEqual([
      ['bomb.tick', 5000],
      ['bomb.tick', 6000],
      ['bomb.tick', 7000],
      ['bomb.tick', 8000],
      ['bomb.tick', 9000],
    ]);
  });

  it('no bomb ticks for a rival holder or an unset fuse', () => {
    const rival = at({ current: 1, bomb: { holder: 2, fuseMs: 18_000, explodesAt: 20_000 } });
    const unset = at({ current: 1, bomb: { holder: 0, fuseMs: 18_000, explodesAt: null } });
    expect(countdownsFor(rival, CLOCK, 10_000)).toEqual([]);
    expect(countdownsFor(unset, CLOCK, 10_000)).toEqual([]);
  });

  it('reads active time: paused time does not count', () => {
    const clock = { ...CLOCK, pausedTotalMs: 4000 };
    // Active now is 9000 − 4000 = 5000, so 5000 ms are left: ticks in 2, 3 and 4 s.
    expect(countdownsFor(yourTurn(10_000), clock, 9000).map((t) => t.delayMs)).toEqual([
      2000, 3000, 4000,
    ]);
  });

  it('keys each tick by deadline and second', () => {
    const keys = countdownsFor(yourTurn(10_000), CLOCK, 7500).map((t) => t.key);
    expect(keys).toEqual(['clock.tick:10000:2', 'clock.tick:10000:1']);
  });
});
