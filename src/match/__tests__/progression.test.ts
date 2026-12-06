// Spec 0015 AC-2, AC-3, AC-6, AC-13, AC-17 (pure part): the level curve, match XP, the unlock
// track and the playable pick.
import * as fc from 'fast-check';

import { CHARACTER_IDS } from '@/engine';

import {
  levelOf,
  matchXp,
  ownedCharacters,
  playablePick,
  progressOf,
  STARTERS,
  TRACK_TOP,
  UNLOCK_TRACK,
  unlockLevel,
  unlocksBetween,
  xpToReach,
  type MatchXpInput,
} from '../progression';

function input(over: Partial<MatchXpInput> = {}): MatchXpInput {
  return {
    mode: 'blitz',
    difficulty: 'easy',
    place: 2,
    rivalPlaces: [1],
    chains: 0,
    slams: 0,
    powersFired: 0,
    ...over,
  };
}

describe('level curve (AC-2)', () => {
  it('matches the retuned thresholds for levels 1 to 9 (AC-17 retune, 2026-12-06)', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9].map(xpToReach)).toEqual([
      0, 40, 240, 560, 1000, 1560, 2240, 3040, 3960,
    ]);
  });

  it('keeps going past level 9 with the same formula', () => {
    expect(xpToReach(10)).toBe(40 + 200 * 8 + 60 * 8 * 7);
    expect(levelOf(xpToReach(12))).toBe(12);
  });

  it('gives the highest level whose threshold is reached', () => {
    expect(levelOf(0)).toBe(1);
    expect(levelOf(39)).toBe(1);
    expect(levelOf(40)).toBe(2);
    expect(levelOf(239)).toBe(2);
    expect(levelOf(3960)).toBe(9);
  });

  it('clamps bad inputs to level 1 and xp 0', () => {
    expect(xpToReach(-3)).toBe(0);
    expect(xpToReach(Number.NaN)).toBe(0);
    expect(levelOf(-5)).toBe(1);
    expect(levelOf(Number.NaN)).toBe(1);
    expect(progressOf(-5)).toEqual({ level: 1, into: 0, needed: 40 });
  });

  it('is monotonic, and progress always sits inside its level', () => {
    fc.assert(
      fc.property(fc.nat({ max: 200_000 }), fc.nat({ max: 5000 }), (xp, extra) => {
        expect(levelOf(xp + extra)).toBeGreaterThanOrEqual(levelOf(xp));
        const p = progressOf(xp);
        expect(p.level).toBe(levelOf(xp));
        expect(p.into).toBeGreaterThanOrEqual(0);
        expect(p.into).toBeLessThan(p.needed);
        expect(xpToReach(p.level) + p.into).toBe(xp);
      }),
    );
  });
});

describe('matchXp (AC-3)', () => {
  it('scores the happy path: a Normal 4 seat Blitz win with 2 chains, 1 slam, 1 power', () => {
    const xp = matchXp(
      input({
        difficulty: 'normal',
        place: 1,
        rivalPlaces: [2, 3, 4],
        chains: 2,
        slams: 1,
        powersFired: 1,
      }),
    );
    expect(xp.lines).toEqual([
      { key: 'finished', xp: 40 },
      { key: 'place', xp: 60 },
      { key: 'win', xp: 30 },
      { key: 'chains', xp: 10 },
      { key: 'slams', xp: 10 },
      { key: 'powers', xp: 10 },
    ]);
    expect(xp.multiplier).toBe(1.25);
    expect(xp.total).toBe(200);
  });

  it('gives exactly 40 for an Easy 2 seat Classic loss, with only the Finished line', () => {
    const xp = matchXp(input({ mode: 'classic', chains: 9, slams: 3, powersFired: 2 }));
    expect(xp).toEqual({ lines: [{ key: 'finished', xp: 40 }], multiplier: 1, total: 40 });
  });

  it('caps chains, slams and powers', () => {
    const xp = matchXp(
      input({ difficulty: 'hard', chains: 9, slams: 8, powersFired: 7, rivalPlaces: [1] }),
    );
    expect(xp.lines.find((l) => l.key === 'chains')?.xp).toBe(25);
    expect(xp.lines.find((l) => l.key === 'slams')?.xp).toBe(30);
    expect(xp.lines.find((l) => l.key === 'powers')?.xp).toBe(20);
    expect(xp.total).toBe(Math.round((40 + 25 + 30 + 20) * 1.5));
  });

  it('rounds halves up and the rest to nearest', () => {
    // 50 at Normal = 62.5 → 63; 45 at Normal = 56.25 → 56.
    expect(matchXp(input({ difficulty: 'normal', chains: 2 })).total).toBe(63);
    expect(matchXp(input({ difficulty: 'normal', chains: 1 })).total).toBe(56);
  });

  it('counts a shared place as beating nobody it shares with, and a shared 1st as a win', () => {
    const xp = matchXp(input({ place: 1, rivalPlaces: [1, 3] }));
    expect(xp.lines).toEqual([
      { key: 'finished', xp: 40 },
      { key: 'place', xp: 20 },
      { key: 'win', xp: 30 },
    ]);
  });

  it('clamps negative counts to 0', () => {
    expect(matchXp(input({ chains: -4, slams: -1, powersFired: -2 })).total).toBe(40);
  });
});

describe('unlock track (AC-6, AC-17)', () => {
  it('adds at least one item at every level from 2 to 9', () => {
    expect(TRACK_TOP).toBe(9);
    for (let level = 2; level <= 9; level += 1) {
      expect(UNLOCK_TRACK[level - 1]?.length).toBeGreaterThan(0);
    }
  });

  it('starts with the four starters at level 1', () => {
    expect(UNLOCK_TRACK[0]).toEqual(STARTERS);
  });

  it('lists every crossed level, and nothing past the track', () => {
    expect(unlocksBetween(1, 3)).toEqual(['character:glitch', 'cardBack:circuit']);
    expect(unlocksBetween(2, 2)).toEqual([]);
    expect(unlocksBetween(9, 14)).toEqual([]);
    expect(unlocksBetween(0, 1)).toEqual(STARTERS);
  });

  it('knows each item level, and null for an unknown id', () => {
    expect(unlockLevel('character:aegis')).toBe(5);
    expect(unlockLevel('table:copperLounge')).toBe(9);
    expect(unlockLevel('cardBack:blitz')).toBe(1);
    expect(unlockLevel('table:moon')).toBeNull();
  });
});

describe('characters (AC-13)', () => {
  it('turns an unowned pick into Random and keeps an owned one', () => {
    expect(playablePick('aegis', STARTERS)).toBe('random');
    expect(playablePick('ember', STARTERS)).toBe('ember');
    expect(playablePick('random', STARTERS)).toBe('random');
  });

  it('lists owned characters in roster order, starters when empty', () => {
    expect(ownedCharacters([...STARTERS, 'character:glitch'])).toEqual([
      'frostbyte',
      'ember',
      'glitch',
    ]);
    expect(ownedCharacters([])).toEqual(['frostbyte', 'ember']);
    expect(ownedCharacters(UNLOCK_TRACK.flat())).toEqual([...CHARACTER_IDS]);
  });
});
