// A late BLITZ! call whose window closed first, or whose hand changed, is dropped with no
// error (spec 0005, AC-9). Every roll here succeeds at the slowest delay and no bot ever arms,
// so some queued calls go stale before they fire.

import type { Policy } from '@/engine';

import { makeHarness, playUntil } from './support/harness';

let mockRolls = 0;

jest.mock('../../bots/policy', () => {
  const actual = jest.requireActual('../../bots/policy');
  return {
    ...actual,
    lateCallDelay: () => {
      mockRolls += 1;
      return 1799;
    },
    makeBotPolicy: (...args: unknown[]): Policy => {
      const real: Policy = actual.makeBotPolicy(...args);
      return (view, rng) => {
        const intent = real(view, rng);
        return intent?.type === 'play' ? { ...intent, blitz: false } : intent;
      };
    },
  };
});

describe('stale late calls (AC-9)', () => {
  it('are dropped silently and the matches keep going', () => {
    let calls = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const h = makeHarness({ seed, seats: 2, difficulty: 'hard' });
      h.runner.start();
      playUntil(h, () => h.store.getState().status === 'over');
      expect(h.reports).toHaveLength(0);
      expect(h.store.getState().status).toBe('over');
      calls += h.runner
        .replay()!
        .moves.filter((m) => m.type === 'callBlitz' && m.seat !== 0).length;
    }
    expect(mockRolls).toBeGreaterThan(0);
    expect(calls).toBeGreaterThan(0);
    expect(calls).toBeLessThan(mockRolls);
  });
});
