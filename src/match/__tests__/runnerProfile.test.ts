// Spec 0015 AC-3, AC-4, AC-5, AC-8 (Use at Rematch), AC-13: the runner awards once per
// finished non drill session, saves the owned pool in the session's setup, and plays a locked
// pick as Random.
import { resetProfileForTests, profileStore } from '@/stores/profileStore';

import { resolveCharacters } from '../characters';
import type { CharacterPick } from '../params';
import { matchXp, STARTERS, type UnlockId } from '../progression';
import type { RunnerProfile } from '../runner';
import { makeHarness, playUntil, type Harness } from './support/harness';

const isOver = (h: Harness) => () => h.store.getState().status === 'over';

/** The real profile store behind a spy, the way `useMatchRunner` wires it. */
function liveProfile(): RunnerProfile & { awardMatch: jest.Mock } {
  return {
    owned: () => profileStore.getState().owned,
    awardMatch: jest.fn((input: Parameters<RunnerProfile['awardMatch']>[0]) =>
      profileStore.getState().awardMatch(input),
    ),
  };
}

beforeEach(() => {
  resetProfileForTests();
});

describe('the match award (AC-3, AC-5)', () => {
  it('awards a finished match and puts the award in the result', () => {
    const profile = liveProfile();
    const h = makeHarness({ seed: 42, mode: 'blitz' }, { profile });
    h.runner.start();
    playUntil(h, isOver(h));
    const result = h.store.getState().result!;
    expect(result.award).not.toBeNull();
    expect(profile.awardMatch).toHaveBeenCalledTimes(1);
    const input = profile.awardMatch.mock.calls[0]![0];
    expect(input.mode).toBe('blitz');
    expect(input.difficulty).toBe('normal');
    expect(input.place).toBe(result.rows.find((r) => r.seat === 0)!.place);
    expect(input.longestChain).toBe(result.longestChain);
    expect(input.character).toBe(h.runner.replay()!.setup.characters![0]);
    expect(result.award!.total).toBe(matchXp(input).total);
    expect(profileStore.getState().xp).toBe(result.award!.total);
    expect(profileStore.getState().stats.matches).toBe(1);
  });

  it('awards nothing without a profile (tests and old callers)', () => {
    const h = makeHarness({ seed: 42 });
    h.runner.start();
    playUntil(h, isOver(h));
    expect(h.store.getState().result!.award).toBeNull();
  });

  it('keeps the result panel when the award throws, and reports it once', () => {
    const profile: RunnerProfile = {
      owned: () => profileStore.getState().owned,
      awardMatch: () => {
        throw new Error('sentry down');
      },
    };
    const h = makeHarness({ seed: 42, mode: 'blitz' }, { profile });
    h.runner.start();
    playUntil(h, isOver(h));
    const s = h.store.getState();
    expect(s.status).toBe('over');
    expect(s.result).not.toBeNull();
    expect(s.result!.award).toBeNull();
    expect(h.reports).toHaveLength(1);
    expect(h.reports[0]!.context.where).toBe('award');
  });
});

describe('at most once (AC-4)', () => {
  it('never awards twice for one session, and a Rematch awards again', () => {
    const profile = liveProfile();
    const h = makeHarness({ seed: 42 }, { profile });
    h.runner.start();
    playUntil(h, isOver(h));
    h.sched.advance(10_000);
    h.runner.pause('button');
    expect(profile.awardMatch).toHaveBeenCalledTimes(1);
    const first = profileStore.getState().xp;

    h.runner.restart();
    playUntil(h, isOver(h));
    expect(profile.awardMatch).toHaveBeenCalledTimes(2);
    expect(profileStore.getState().xp).toBeGreaterThan(first);
    expect(profileStore.getState().stats.matches).toBe(2);
  });

  it('awards nothing when you leave early', () => {
    const profile = liveProfile();
    const h = makeHarness({ seed: 42 }, { profile });
    h.runner.start();
    h.sched.advance(5000);
    h.runner.restart();
    h.sched.advance(5000);
    h.runner.dispose();
    expect(profile.awardMatch).not.toHaveBeenCalled();
    expect(profileStore.getState().xp).toBe(0);
  });

  it('awards nothing for a drill', () => {
    const a = (face: number) => (face - 1) * 2;
    const b = (face: number) => 18 + (face - 1) * 2;
    const profile = liveProfile();
    const h = makeHarness(
      {
        seats: 2,
        mode: 'blitz',
        difficulty: 'easy',
        seed: 77,
        lineup: ['nova'],
        characters: [null, null],
        drill: {
          deal: { hands: [[a(5)], [b(7), b(8)]], start: a(3), drawTop: [], first: 0 },
          script: { 1: [] },
          twists: {},
          thinkMs: 500,
        },
      },
      { profile },
    );
    h.runner.start();
    playUntil(h, isOver(h), { maxMs: 60_000 });
    expect(h.store.getState().status).toBe('over');
    expect(h.store.getState().result!.award).toBeNull();
    expect(profile.awardMatch).not.toHaveBeenCalled();
  });
});

describe('owned pool and playable pick (AC-13)', () => {
  it('plays a locked pick as Random from the owned pool, and saves the pool', () => {
    const profile = liveProfile();
    const h = makeHarness({ seed: 5, mode: 'blitz', character: 'aegis' }, { profile });
    h.runner.start();
    const setup = h.runner.replay()!.setup;
    expect(setup.character).toBe('random');
    expect(setup.pool).toEqual(['frostbyte', 'ember']);
    expect(['frostbyte', 'ember']).toContain(setup.characters![0]);
  });

  it('keeps an owned pick', () => {
    const h = makeHarness(
      { seed: 5, mode: 'blitz', character: 'ember' },
      { profile: liveProfile() },
    );
    h.runner.start();
    expect(h.runner.replay()!.setup.characters![0]).toBe('ember');
  });

  it('replays the same characters from the saved setup after more unlocks', () => {
    const h = makeHarness({ seed: 11, mode: 'blitz' }, { profile: liveProfile() });
    h.runner.start();
    const { seed, setup } = h.runner.replay()!;
    profileStore.setState({ owned: [...STARTERS, 'character:glitch', 'character:aegis'] });
    expect(
      resolveCharacters(seed, setup.mode, setup.character!, setup.lineup!, setup.pool),
    ).toEqual(setup.characters);
  });

  it('draws seat 0 only from the pool over many seeds, while bots keep the full roster', () => {
    const pool = ['frostbyte', 'ember', 'glitch'] as const;
    const botCharacters = new Set<string>();
    for (let seed = 0; seed < 200; seed += 1) {
      const out = resolveCharacters(seed, 'blitz', 'random', ['volt', 'nova', 'pixel'], pool);
      expect(pool).toContain(out[0]);
      for (const id of out.slice(1)) botCharacters.add(id!);
    }
    expect(botCharacters).toContain('aegis');
  });

  it('gives the pre pool draws when the pool is the full roster', () => {
    for (let seed = 0; seed < 50; seed += 1) {
      expect(resolveCharacters(seed, 'blitz', 'random', ['volt', 'nova'])).toEqual(
        resolveCharacters(
          seed,
          'blitz',
          'random',
          ['volt', 'nova'],
          ['frostbyte', 'ember', 'glitch', 'aegis'],
        ),
      );
    }
  });
});

describe('Use at Rematch (AC-8)', () => {
  it('reads the saved pick again at each session after the first', () => {
    let pick: CharacterPick = 'frostbyte';
    const owned: UnlockId[] = [...STARTERS, 'character:glitch'];
    const h = makeHarness(
      { seed: 3, mode: 'blitz', character: 'ember' },
      {
        profile: { owned: () => owned, awardMatch: jest.fn() },
        currentPick: () => pick,
      },
    );
    h.runner.start();
    expect(h.runner.replay()!.setup.characters![0]).toBe('ember');
    pick = 'glitch';
    h.runner.restart();
    expect(h.runner.replay()!.setup.character).toBe('glitch');
    expect(h.runner.replay()!.setup.characters![0]).toBe('glitch');
  });
});
