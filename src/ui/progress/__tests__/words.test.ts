// Spec 0015 AC-3, AC-8, AC-10 to AC-13: every user visible progression string comes from
// `words.ts`, built from the theme's words and names, never from the raw ids.
import * as fc from 'fast-check';

import { UNLOCK_TRACK, xpToReach, type UnlockId } from '@/match/progression';
import type { AwardResult } from '@/stores/profileStore';

import {
  awardAnnouncement,
  badgeLabel,
  fill,
  levelLabel,
  multiplierLabel,
  splitUnlock,
  toNextIn,
  toNextLabel,
  unlockKindName,
  unlockName,
} from '../words';

describe('fill', () => {
  it('fills every known slot and leaves an unknown one as written', () => {
    expect(fill('{n} XP to level {l}', { n: 20, l: 3 })).toBe('20 XP to level 3');
    expect(fill('Level {l}, {missing}', { l: 2 })).toBe('Level 2, {missing}');
  });
});

describe('unlock names (AC-11, AC-12, AC-13)', () => {
  it('splits an id into its kind and key', () => {
    expect(splitUnlock('table:deepTide')).toEqual({ kind: 'table', key: 'deepTide' });
    expect(splitUnlock('cardBack:arcadeToken')).toEqual({ kind: 'cardBack', key: 'arcadeToken' });
  });

  it('names one item of each kind, and its kind, in plain words', () => {
    expect(unlockName('character:glitch')).toBe('Glitch');
    expect(unlockName('cardBack:arcadeToken')).toBe('Arcade Token');
    expect(unlockName('table:copperLounge')).toBe('Copper Lounge');
    expect(unlockKindName('character:glitch')).toBe('Character');
    expect(unlockKindName('cardBack:circuit')).toBe('Card back');
    expect(unlockKindName('table:rooftop')).toBe('Table');
  });

  it('gives every item on the track a real name, never its id', () => {
    for (const id of UNLOCK_TRACK.flat()) {
      const name = unlockName(id);
      expect(name).toBeTruthy();
      expect(name).not.toContain(':');
      expect(name).not.toBe(splitUnlock(id).key);
    }
  });
});

describe('multiplierLabel (AC-3)', () => {
  it('names the tier the award was earned on', () => {
    expect(multiplierLabel(1.25)).toBe('Normal ×1.25');
    expect(multiplierLabel(1.5)).toBe('Hard ×1.5');
  });

  it('shows no line on Easy, or for a multiplier no tier uses', () => {
    expect(multiplierLabel(1)).toBeNull();
    expect(multiplierLabel(2)).toBeNull();
  });
});

describe('level and to next labels (AC-10, AC-11)', () => {
  it('counts what is left to the next level', () => {
    expect(levelLabel(4)).toBe('Level 4');
    expect(toNextLabel(0)).toBe('40 XP to level 2');
    expect(toNextLabel(300)).toBe('260 XP to level 4');
  });

  it('counts inside the given level, and never below zero when a fill ends on the threshold', () => {
    expect(toNextIn(2, 100)).toBe('140 XP to level 3');
    expect(toNextIn(2, xpToReach(3))).toBe('0 XP to level 3');
    expect(toNextIn(2, xpToReach(3) + 50)).toBe('0 XP to level 3');
  });

  it('always agrees between the two forms at the level the XP is in', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 20_000 }), (xp) => {
        let level = 1;
        while (xpToReach(level + 1) <= xp) level += 1;
        expect(toNextIn(level, xp)).toBe(toNextLabel(xp));
      }),
    );
  });
});

describe('badgeLabel (AC-10)', () => {
  it('reads the level and the XP into it, and adds new unlocks only when there are some', () => {
    expect(badgeLabel(300, false)).toBe('Level 3, 60 of 320 XP to the next level, open profile');
    expect(badgeLabel(300, true)).toBe(
      'Level 3, 60 of 320 XP to the next level, open profile, new unlocks',
    );
  });
});

describe('awardAnnouncement (AC-8)', () => {
  const base: AwardResult = {
    lines: [{ key: 'finished', xp: 40 }],
    multiplier: 1,
    total: 40,
    xpBefore: 0,
    xpAfter: 40,
    levelBefore: 1,
    levelAfter: 2,
    unlocked: [],
  };

  it('says the XP and the level once, then each unlock by name in order', () => {
    expect(awardAnnouncement(base)).toBe('Plus 40 XP. Level 2.');
    const unlocked: UnlockId[] = ['character:glitch', 'cardBack:circuit'];
    expect(awardAnnouncement({ ...base, total: 240, levelAfter: 3, unlocked })).toBe(
      'Plus 240 XP. Level 3. Unlocked Glitch. Unlocked Circuit.',
    );
  });
});
