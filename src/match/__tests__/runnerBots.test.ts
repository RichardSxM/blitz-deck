// The runner with the rivals (spec 0005, build task 2): lineup and difficulty through restart,
// seat meta in the store, and late BLITZ! calls from the bot queue. AC-1, AC-2, AC-9, AC-14,
// plus the AC-15 source scan that the starter bot stays out of the runner.

import { drawLineup } from '@/bots/roster';
import { starterPolicy, starterThinkMs } from '@/bots/starter';
import type { Move } from '@/engine';
import { createMatchStore } from '@/stores/matchStore';

import { createMatchRunner, type MatchSetup } from '../runner';
import { makeHarness, playUntil, type Harness } from './support/harness';

const isOver = (h: Harness) => () => h.store.getState().status === 'over';

describe('a Normal table (AC-1, AC-2)', () => {
  const h = makeHarness({ seed: 42 });
  h.runner.start();

  it('fills the opponent seats from the seeded lineup, with tags', () => {
    const lineup = drawLineup(42, 3);
    const names = { volt: 'Volt', nova: 'Nova', pixel: 'Pixel' };
    const tags = { volt: 'Aggro', nova: 'Careful', pixel: 'Chaos' };
    expect(h.store.getState().seatMeta).toEqual([
      { name: 'You', tag: null },
      ...lineup.map((id) => ({ name: names[id], tag: tags[id] })),
    ]);
    expect(h.store.getState().difficulty).toBe('normal');
    expect(h.runner.replay()!.setup).toEqual({
      seats: 4,
      mode: 'classic',
      seed: 42,
      difficulty: 'normal',
      lineup,
      // Spec 0008 AC-11: the pick and the resolved characters (all null in Classic).
      character: 'random',
      characters: [null, null, null, null],
    });
  });

  it('plays to over, then a rematch keeps the lineup and difficulty with a new seed', () => {
    playUntil(h, isOver(h));
    expect(h.reports).toHaveLength(0);
    const before = h.store.getState().seatMeta;
    const lineup = h.runner.replay()!.setup.lineup;
    h.runner.restart();
    expect(h.runner.replay()!.seed).toBe(1001);
    expect(h.runner.replay()!.setup.lineup).toEqual(lineup);
    expect(h.store.getState().seatMeta).toEqual(before);
    expect(h.store.getState().difficulty).toBe('normal');
  });
});

describe('lineup (AC-1)', () => {
  const deps = () => ({
    clock: () => 0,
    setTimer: () => 0,
    clearTimer: () => undefined,
    randomSeed: () => 1,
    store: createMatchStore(),
    report: () => undefined,
  });
  const make = (setup: Partial<MatchSetup>) => () =>
    createMatchRunner({ seats: 4, mode: 'classic', difficulty: 'easy', ...setup }, deps());

  it('throws at create on a wrong length or an unknown id', () => {
    expect(make({ lineup: ['volt', 'nova'] })).toThrow(/bad lineup/);
    expect(make({ seats: 2, lineup: ['volt', 'nova'] })).toThrow(/bad lineup/);
    expect(make({ lineup: ['volt', 'nova', 'rex' as never] })).toThrow(/bad lineup/);
    expect(make({ difficulty: 'expert' as never })).toThrow(/bad setup/);
  });

  it('uses a given lineup as is, duplicates allowed', () => {
    const h = makeHarness({ seats: 3, seed: 5, lineup: ['pixel', 'pixel'], difficulty: 'hard' });
    h.runner.start();
    expect(h.store.getState().seatMeta.map((m) => m.name)).toEqual(['You', 'Pixel', 'Pixel']);
    expect(h.store.getState().difficulty).toBe('hard');
  });

  it('draws the lineup once from the first seed and keeps it on restart', () => {
    const h = makeHarness({ seats: 3 }, { seeds: [77, 88, 99] });
    h.runner.start();
    expect(h.runner.replay()!.setup.lineup).toEqual(drawLineup(77, 2));
    h.runner.restart();
    h.runner.restart();
    expect(h.runner.replay()!.seed).toBe(99);
    expect(h.runner.replay()!.setup.lineup).toEqual(drawLineup(77, 2));
  });
});

/** The bot `callBlitz` moves of a finished match, with the wall time each one was published. */
function playWithLateCalls(seed: number): {
  h: Harness;
  calls: { move: Move & { seat: number }; wall: number }[];
} {
  const h = makeHarness({ seed, difficulty: 'easy' });
  const wallOf = new Map<number, number>();
  h.runner.subscribe((b) => {
    for (const e of b.events)
      if (e.type === 'blitzCalled' && e.seat !== 0) wallOf.set(e.at, h.sched.now);
  });
  h.runner.start();
  playUntil(h, isOver(h));
  const calls = h.runner
    .replay()!
    .moves.filter((m): m is Move & { type: 'callBlitz'; seat: number } => m.type === 'callBlitz')
    .filter((m) => m.seat !== 0)
    .map((move) => ({ move, wall: wallOf.get(move.at) ?? -1 }));
  return { h, calls };
}

describe('late BLITZ! calls (AC-9)', () => {
  const runs = Array.from({ length: 12 }, (_, i) => playWithLateCalls(300 + i));
  const all = runs.flatMap((r) =>
    r.calls.map((c) => ({ ...c, moves: r.h.runner.replay()!.moves })),
  );

  it('bots call late at Easy sometimes, and no match breaks', () => {
    expect(all.length).toBeGreaterThan(0);
    for (const r of runs) {
      expect(r.h.reports).toHaveLength(0);
      expect(r.h.store.getState().status).toBe('over');
    }
  });

  it('each late call lands 500 to 1799 ms after the settle that opened its window', () => {
    for (const { move, moves } of all) {
      const i = moves.indexOf(move);
      const play = moves
        .slice(0, i)
        .findLast((m) => m.type === 'play' && 'seat' in m && m.seat === move.seat);
      expect(play).toBeDefined();
      const opened = moves.slice(moves.indexOf(play!)).find((m) => m.type === 'settle')!;
      expect(move.at - opened.at).toBeGreaterThanOrEqual(500);
      expect(move.at - opened.at).toBeLessThanOrEqual(1799);
    }
  });

  it('runs at its own time (the bot timer re-arms for an earlier entry)', () => {
    for (const { move, wall } of all) expect(wall).toBe(move.at);
  });

  it('no penalty follows a late call', () => {
    for (const r of runs) {
      const events = r.h.batches.flatMap((b) => b.events);
      for (const c of r.calls) {
        const missed = events.find(
          (e) =>
            e.type === 'blitzMissed' &&
            e.seat === c.move.seat &&
            e.at > c.move.at &&
            e.at <= c.move.at + 2000,
        );
        expect(missed).toBeUndefined();
      }
    }
  });

  it('pausing during a late call delay shifts it in active time only', () => {
    const { h: clean, calls } = runs.find((r) => r.calls.length > 0)!;
    const seed = clean.runner.replay()!.seed;
    const first = calls[0]!.move;
    const paused = makeHarness({ seed, difficulty: 'easy' });
    paused.runner.start();
    // The human steps every 100 ms, so pausing on a 100 ms boundary keeps its taps in step.
    const pauseAt = Math.floor((first.at - 400) / 100) * 100;
    playUntil(paused, () => paused.sched.now >= pauseAt);
    paused.runner.pause('button');
    paused.sched.advance(10_000);
    paused.runner.resume();
    playUntil(paused, isOver(paused));
    expect(paused.reports).toHaveLength(0);
    expect(paused.runner.replay()!.moves).toEqual(clean.runner.replay()!.moves);
  });
});

describe('the starter bot stays a test stand in (AC-15)', () => {
  // The project has no Node types, so the scan types the two fs calls it needs itself.
  type Entry = { name: string; isDirectory(): boolean };
  type Fs = {
    readdirSync(dir: string, opts: { withFileTypes: true }): Entry[];
    readFileSync(file: string, encoding: 'utf8'): string;
  };
  const fs = jest.requireActual<Fs>('fs');
  const testPath = expect.getState().testPath!.replace(/\\/g, '/');
  const src = testPath.slice(0, testPath.lastIndexOf('/src/') + '/src'.length);

  function sourceFiles(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = `${dir}/${entry.name}`;
      if (entry.isDirectory()) return sourceFiles(full);
      return /\.tsx?$/.test(entry.name) ? [full] : [];
    });
  }

  it('is imported by nothing outside src/bots/, the runner included', () => {
    const importers = sourceFiles(src)
      .filter((file) => !file.startsWith(`${src}/bots/`))
      // This file imports the starter to check its exports below.
      .filter((file) => file !== testPath)
      .filter((file) => /bots\/starter['"]/.test(fs.readFileSync(file, 'utf8')))
      .map((file) => file.slice(src.length + 1));
    expect(importers).toEqual([]);
    // Guard against a scan that silently finds nothing.
    expect(sourceFiles(src)).toContain(`${src}/match/runner.ts`);
  });

  it('still exports the stand in policy and think time from src/bots/starter.ts', () => {
    expect(typeof starterPolicy).toBe('function');
    expect(typeof starterThinkMs).toBe('function');
  });
});
