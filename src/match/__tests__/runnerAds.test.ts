// Spec 0018 AC-5, AC-15: the runner's `onMatchFinished`. It is called once per finished, awarded
// non tutorial match, and never for a quit, a restart mid match, a drill or a runner with no
// profile. A throwing dep never breaks the match.
import { profileStore, resetProfileForTests } from '@/stores/profileStore';

import type { DrillSetup, RunnerProfile } from '../runner';
import { makeHarness, playUntil, type Harness } from './support/harness';

const isOver = (h: Harness) => () => h.store.getState().status === 'over';

const profile: RunnerProfile = {
  owned: () => profileStore.getState().owned,
  awardMatch: (input) => profileStore.getState().awardMatch(input),
};

beforeEach(() => {
  resetProfileForTests();
});

function harness(onMatchFinished: () => void, setup: Parameters<typeof makeHarness>[0] = {}) {
  return makeHarness({ seed: 42, mode: 'blitz', seats: 3, ...setup }, { profile, onMatchFinished });
}

describe('onMatchFinished', () => {
  it('is called once when a match finishes, and again for a Rematch that finishes', () => {
    const finished = jest.fn();
    const h = harness(finished);
    h.runner.start();
    playUntil(h, isOver(h));
    expect(finished).toHaveBeenCalledTimes(1);
    h.runner.dispose();
    h.runner.dispose();
    expect(finished).toHaveBeenCalledTimes(1);
  });

  it('counts a Rematch that finishes as a second match', () => {
    const finished = jest.fn();
    const h = harness(finished);
    h.runner.start();
    playUntil(h, isOver(h));
    h.runner.restart();
    playUntil(h, isOver(h));
    expect(finished).toHaveBeenCalledTimes(2);
  });

  it('is never called for a quit or a restart mid match', () => {
    const finished = jest.fn();
    const h = harness(finished);
    h.runner.start();
    h.sched.advance(3000);
    h.runner.restart();
    h.sched.advance(3000);
    h.runner.pause('button');
    h.runner.dispose();
    expect(finished).not.toHaveBeenCalled();
  });

  it('is never called without a profile', () => {
    const finished = jest.fn();
    const h = makeHarness({ seed: 42 }, { onMatchFinished: finished });
    h.runner.start();
    playUntil(h, isOver(h));
    expect(finished).not.toHaveBeenCalled();
  });

  it('is never called for a tutorial drill', () => {
    const a = (face: number, copy = 0) => (face - 1) * 2 + copy;
    const b = (face: number, copy = 0) => 18 + (face - 1) * 2 + copy;
    const drill: DrillSetup = {
      deal: {
        hands: [[a(3)], [a(5), b(9)]],
        start: a(1),
        drawTop: [],
        first: 0,
      },
      script: {},
      twists: {},
      thinkMs: 700,
    };
    const finished = jest.fn();
    const h = harness(finished, {
      seats: 2,
      seed: 77,
      lineup: ['nova'],
      characters: [null, null],
      drill,
    });
    h.runner.start();
    h.sched.advance(60_000);
    expect(finished).not.toHaveBeenCalled();
  });

  it('a throwing dep never breaks the match or its award', () => {
    const h = harness(() => {
      throw new Error('ads down');
    });
    h.runner.start();
    playUntil(h, isOver(h));
    expect(h.store.getState().status).toBe('over');
    expect(h.store.getState().result!.award).not.toBeNull();
    expect(h.store.getState().result!.bonusClaimed).toBe(false);
    expect(h.reports).toEqual([]);
  });
});
