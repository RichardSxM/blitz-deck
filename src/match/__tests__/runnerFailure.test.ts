// The error path (spec 0004, AC-14): a rejected bot move freezes the match and reports once.

import { drawLineup } from '@/bots/roster';
import type { Policy } from '@/engine';

import { resolveCharacters } from '../characters';
import { makeHarness, playUntil } from './support/harness';

let mockBroken: 'illegal' | 'pass' | false = false;

jest.mock('../../bots/policy', () => {
  const actual = jest.requireActual('../../bots/policy');
  return {
    ...actual,
    makeBotPolicy: (...args: unknown[]): Policy => {
      const real: Policy = actual.makeBotPolicy(...args);
      return (view, rng) => {
        const intent = real(view, rng);
        if (!intent || !mockBroken) return intent;
        // An illegal move: a card id no hand can hold. Or a pass on its own turn.
        return mockBroken === 'pass' ? null : { type: 'play', seat: view.seat, cards: [-1] };
      };
    },
  };
});

describe('a rejected bot move (AC-14)', () => {
  afterEach(() => {
    mockBroken = false;
  });

  it('freezes the match, shows the error overlay and reports once with seed and moves', () => {
    const h = makeHarness({ seed: 31 });
    h.runner.start();
    mockBroken = 'illegal';
    playUntil(h, () => h.store.getState().status === 'error', { maxMs: 60_000 });

    const s = h.store.getState();
    expect(s.status).toBe('error');
    expect(s.overlay).toBe('error');
    expect(h.reports).toHaveLength(1);
    const { context, error } = h.reports[0]!;
    expect(context.seed).toBe(31);
    expect(context.setup).toEqual({
      seats: 4,
      mode: 'classic',
      seed: 31,
      difficulty: 'normal',
      lineup: drawLineup(31, 3),
      character: 'random',
      characters: [null, null, null, null],
    });
    expect(context.moves.length).toBeGreaterThan(0);
    expect(error.message).toMatch(/rejected/);

    // Frozen: nothing more happens.
    const moves = h.runner.replay()!.moves.length;
    expect(h.sched.pending()).toBe(0);
    h.sched.advance(60_000);
    expect(h.runner.replay()!.moves).toHaveLength(moves);
    expect(h.reports).toHaveLength(1);
  });

  it('a bot that passes on its own turn takes the same error path', () => {
    const h = makeHarness({ seed: 31, difficulty: 'hard', lineup: ['pixel', 'pixel', 'volt'] });
    h.runner.start();
    mockBroken = 'pass';
    playUntil(h, () => h.store.getState().status === 'error', { maxMs: 60_000 });
    expect(h.store.getState().overlay).toBe('error');
    expect(h.reports).toHaveLength(1);
    expect(h.reports[0]!.error.message).toMatch(/passed on its own turn/);
    expect(h.reports[0]!.context.setup).toMatchObject({
      difficulty: 'hard',
      lineup: ['pixel', 'pixel', 'volt'],
    });
  });

  it('reports your Blitz pick and the resolved characters (spec 0008, AC-11)', () => {
    const lineup = ['volt', 'nova', 'pixel'] as const;
    const h = makeHarness({ seed: 31, mode: 'blitz', character: 'glitch', lineup: [...lineup] });
    h.runner.start();
    mockBroken = 'illegal';
    playUntil(h, () => h.store.getState().status === 'error', { maxMs: 60_000 });

    expect(h.reports).toHaveLength(1);
    const { setup } = h.reports[0]!.context;
    expect(setup).toMatchObject({ mode: 'blitz', character: 'glitch' });
    expect(setup.characters).toEqual(resolveCharacters(31, 'blitz', 'glitch', [...lineup]));
    expect(setup.characters?.[0]).toBe('glitch');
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
