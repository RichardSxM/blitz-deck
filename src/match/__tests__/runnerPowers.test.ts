// Spec 0008 AC-8, AC-11, AC-12: the runner resolves characters per session and sends your
// power through `firePower`, stamped on JS; off your `choose` turn it does nothing, and an
// engine rejection only shakes the meter.
import { resolveCharacters } from '../characters';
import { makeHarness, playToFullMeter } from './support/harness';

/** Seed 3 fills your meter with the greedy chain player (found by probing seeds 1 to 3 once the 106 card Blitz deck landed, spec 0011). */
const SEED = 3;

describe('characters per session (AC-8, AC-11)', () => {
  it('resolves from the seed, carries pick and result in setup, and re-resolves on restart', () => {
    const h = makeHarness(
      { mode: 'blitz', seed: SEED, character: 'random', lineup: ['volt', 'nova', 'pixel'] },
      { seeds: [77] },
    );
    h.runner.start();
    const first = h.runner.replay()!.setup;
    expect(first.character).toBe('random');
    expect(first.characters).toEqual(
      resolveCharacters(SEED, 'blitz', 'random', ['volt', 'nova', 'pixel']),
    );
    expect(h.store.getState().view?.characterId).toBe(first.characters?.[0]);

    h.runner.restart();
    const next = h.runner.replay()!;
    expect(next.seed).toBe(77);
    expect(next.setup.character).toBe('random');
    expect(next.setup.characters).toEqual(
      resolveCharacters(77, 'blitz', 'random', ['volt', 'nova', 'pixel']),
    );
  });

  it('rejects an unknown pick', () => {
    expect(() => makeHarness({ mode: 'blitz', character: 'volt' as never })).toThrow(
      /bad character/,
    );
  });
});

describe('runner.firePower (AC-12)', () => {
  it('fires Shield, then waits for the power budget before your turn resumes', () => {
    const h = makeHarness({ mode: 'blitz', seed: SEED, character: 'aegis' });
    h.runner.start();
    expect(playToFullMeter(h)).toBe(true);
    const moves = h.runner.replay()!.moves.length;

    h.runner.firePower(undefined, h.sched.now);
    const after = h.store.getState();
    expect(after.view?.shielded).toBe(true);
    expect(after.view?.meter).toBe(0);
    expect(after.view?.turn.stage).toBe('awaitingSettle');
    const fired = h.runner.replay()!.moves.slice(moves);
    expect(fired).toEqual([{ type: 'firePower', seat: 0, at: expect.any(Number) }]);
    expect(h.batches.at(-1)?.events.map((e) => e.type)).toEqual(
      expect.arrayContaining(['meterChanged', 'powerFired', 'shieldUp']),
    );

    h.sched.advance(999);
    expect(h.store.getState().view?.turn.stage).toBe('awaitingSettle');
    h.sched.advance(2);
    expect(h.store.getState().view?.turn.stage).toBe('choose');
    expect(h.store.getState().view?.current).toBe(0);
  });

  it('fires Freeze at a rival chip target', () => {
    const h = makeHarness({ mode: 'blitz', seed: SEED, character: 'frostbyte' });
    h.runner.start();
    expect(playToFullMeter(h)).toBe(true);
    const target = h.store.getState().hints?.powerTargets[0];
    expect(target).toBeDefined();

    h.runner.firePower({ target: target! }, h.sched.now);
    expect(h.store.getState().view?.seats[target!]?.frozen).toBe(true);
    expect(h.shakes).toEqual([]);
  });

  it('shakes the meter and changes nothing when the engine rejects the args', () => {
    const h = makeHarness({ mode: 'blitz', seed: SEED, character: 'aegis' });
    h.runner.start();
    expect(playToFullMeter(h)).toBe(true);
    const moves = h.runner.replay()!.moves.length;
    const meter = h.store.getState().view?.meter;

    h.runner.firePower({ target: 1 }, h.sched.now);
    expect(h.shakes).toEqual(['meter']);
    expect(h.crumbs.at(-1)).toMatchObject({
      message: 'human move rejected',
      data: { error: 'BAD_POWER_ARGS' },
    });
    expect(h.runner.replay()!.moves).toHaveLength(moves);
    expect(h.store.getState().view?.meter).toBe(meter);
  });

  it('does nothing off your choose turn or while paused', () => {
    const h = makeHarness({ mode: 'blitz', seed: SEED, character: 'aegis' });
    h.runner.start();
    // Still dealing: your turn has not begun.
    h.runner.firePower(undefined, h.sched.now);
    expect(h.runner.replay()!.moves).toEqual([]);

    expect(playToFullMeter(h)).toBe(true);
    const moves = h.runner.replay()!.moves.length;
    h.runner.pause('button');
    h.runner.firePower(undefined, h.sched.now);
    expect(h.runner.replay()!.moves).toHaveLength(moves);
    expect(h.shakes).toEqual([]);
  });
});
