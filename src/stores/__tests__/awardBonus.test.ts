// Spec 0018 AC-6: the reward ad's bonus. `awardBonus` grants `old.total` again (levels and
// unlocks as usual, with the spec 0017 events) and returns the combined award; `claimBonus`
// writes it to the result once.
import { levelOf, unlocksBetween, xpToReach } from '@/match/progression';
import * as analytics from '@/services/analytics';
import { claimBonus, createMatchStore, type ResultSummary } from '@/stores/matchStore';
import { profileStore, resetProfileForTests, type AwardResult } from '@/stores/profileStore';

beforeEach(() => {
  resetProfileForTests();
  jest.restoreAllMocks();
});

/** An award already applied to the profile: `total` XP from `xpBefore`. */
function applied(xpBefore: number, total: number): AwardResult {
  profileStore.setState({ xp: xpBefore + total });
  return {
    lines: [
      { key: 'finished', xp: total - 5 },
      { key: 'win', xp: 5 },
    ],
    multiplier: 1.25,
    total,
    xpBefore,
    xpAfter: xpBefore + total,
    levelBefore: levelOf(xpBefore),
    levelAfter: levelOf(xpBefore + total),
    unlocked: [],
  };
}

describe('awardBonus', () => {
  it('doubles the total, appends the adBonus line and keeps the old start', () => {
    const old = applied(0, 20);
    const combined = profileStore.getState().awardBonus(old)!;
    expect(combined).toEqual({
      lines: [...old.lines, { key: 'adBonus', xp: 20 }],
      multiplier: 1.25,
      total: 40,
      xpBefore: 0,
      levelBefore: old.levelBefore,
      xpAfter: 40,
      levelAfter: levelOf(40),
      unlocked: unlocksBetween(old.levelAfter, levelOf(40)),
    });
    expect(profileStore.getState().xp).toBe(40);
  });

  it('a bonus that crosses a level unlocks its items and sends level_up and unlock_earned', () => {
    const track = jest.spyOn(analytics, 'track').mockImplementation(() => undefined);
    const top = xpToReach(3);
    const old = applied(top - 30, 20);
    const combined = profileStore.getState().awardBonus(old)!;
    const crossed = unlocksBetween(2, 3);
    expect(combined.levelAfter).toBe(3);
    expect(combined.unlocked).toEqual(crossed);
    expect(profileStore.getState().owned).toEqual(expect.arrayContaining(crossed));
    const names = track.mock.calls.map(([e]) => e.name);
    expect(names.filter((n) => n === 'level_up')).toHaveLength(1);
    expect(names.filter((n) => n === 'unlock_earned')).toHaveLength(crossed.length);
  });

  it('keeps the old unlocks first and never repeats one', () => {
    const old = { ...applied(0, 20), unlocked: ['table:neonGrid' as const] };
    const combined = profileStore.getState().awardBonus(old)!;
    expect(combined.unlocked[0]).toBe('table:neonGrid');
    expect(new Set(combined.unlocked).size).toBe(combined.unlocked.length);
  });

  it('returns null and writes nothing when there is nothing to double', () => {
    const old = applied(100, 0);
    expect(profileStore.getState().awardBonus(old)).toBeNull();
    expect(profileStore.getState().xp).toBe(100);
  });
});

describe('claimBonus', () => {
  const result = (award: AwardResult | null): ResultSummary => ({
    rows: [],
    you: { cardsPlayed: 0, stacksPassed: 0, blitzMisses: 0 },
    longestChain: null,
    powersFired: null,
    slams: null,
    timeouts: null,
    blasts: null,
    matchTimeMs: 0,
    turnCount: 0,
    reason: 'out',
    youWon: true,
    award,
    bonusClaimed: false,
  });

  it('sets the combined award and bonusClaimed, once', () => {
    const store = createMatchStore();
    const old = applied(0, 20);
    store.setState({ result: result(old) });
    const combined = { ...old, total: 40 };
    claimBonus(combined, store);
    expect(store.getState().result).toMatchObject({ award: combined, bonusClaimed: true });
    claimBonus({ ...old, total: 999 }, store);
    expect(store.getState().result!.award!.total).toBe(40);
  });

  it('writes nothing with no result', () => {
    const store = createMatchStore();
    claimBonus(applied(0, 20), store);
    expect(store.getState().result).toBeNull();
  });
});
