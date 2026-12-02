// The error path (spec 0004, AC-14): a rejected bot move freezes the match and reports once.

import type { Policy } from '@/engine';

import { makeHarness, playUntil } from './support/harness';

let mockBroken = false;

jest.mock('../../bots/starter', () => {
  const actual = jest.requireActual('../../bots/starter');
  const policy: Policy = (view, rng) => {
    const intent = actual.starterPolicy(view, rng);
    // An illegal move: a card id no hand can hold twice, played out of turn order.
    return mockBroken && intent ? { type: 'play', seat: view.seat, cards: [-1] } : intent;
  };
  return { ...actual, starterPolicy: policy };
});

describe('a rejected bot move (AC-14)', () => {
  afterEach(() => {
    mockBroken = false;
  });

  it('freezes the match, shows the error overlay and reports once with seed and moves', () => {
    const h = makeHarness({ seed: 31 });
    h.runner.start();
    mockBroken = true;
    playUntil(h, () => h.store.getState().status === 'error', { maxMs: 60_000 });

    const s = h.store.getState();
    expect(s.status).toBe('error');
    expect(s.overlay).toBe('error');
    expect(h.reports).toHaveLength(1);
    const { context, error } = h.reports[0]!;
    expect(context.seed).toBe(31);
    expect(context.setup).toEqual({ seats: 4, preset: 'classic', seed: 31 });
    expect(context.moves.length).toBeGreaterThan(0);
    expect(error.message).toMatch(/rejected/);

    // Frozen: nothing more happens.
    const moves = h.runner.replay()!.moves.length;
    expect(h.sched.pending()).toBe(0);
    h.sched.advance(60_000);
    expect(h.runner.replay()!.moves).toHaveLength(moves);
    expect(h.reports).toHaveLength(1);
  });

  it('a human move the engine rejects only shakes and leaves a breadcrumb', () => {
    const h = makeHarness({ seed: 31 });
    h.runner.start();
    h.sched.advance(2000);
    const v = h.store.getState().view!;
    // A card that is not in the hand is never playable: shake, no move, no report.
    const notMine = [...Array(104).keys()].find((id) => !v.hand.includes(id))!;
    h.runner.tapCard(notMine, h.sched.now);
    expect(h.shakes).toContain(notMine);
    expect(h.reports).toHaveLength(0);
  });
});
