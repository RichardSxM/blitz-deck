// Spec 0015 AC-1, AC-5, AC-6, AC-7 (store part), AC-18: the profile record, its sanitizing,
// the awards and the store's other actions.
import * as fc from 'fast-check';

import { STARTERS, UNLOCK_TRACK } from '@/match/progression';
import * as analytics from '@/services/analytics';
import * as sentry from '@/services/sentry';

import {
  applyMatchAward,
  defaultProfile,
  PROFILE_KEY,
  profileStore,
  resetProfileForTests,
  sanitizeProfile,
  type MatchAwardInput,
} from '../profileStore';

type Persist = typeof import('../persist');
type Profile = typeof import('../profileStore');

function fakeKv(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getString: (key: string) => map.get(key),
    set: (key: string, value: string) => void map.set(key, value),
    remove: (key: string) => map.delete(key),
  };
}

/** A cold launch: fresh modules, the storage pointed at `kv` before the store hydrates. */
function load(kv: ReturnType<typeof fakeKv>) {
  let profile!: Profile;
  jest.isolateModules(() => {
    jest.requireActual<Persist>('../persist').setKeyValueForTests(kv);
    profile = jest.requireActual<Profile>('../profileStore');
  });
  return profile;
}

function win(over: Partial<MatchAwardInput> = {}): MatchAwardInput {
  return {
    mode: 'blitz',
    difficulty: 'normal',
    place: 1,
    rivalPlaces: [2, 3, 4],
    chains: 2,
    slams: 1,
    powersFired: 1,
    longestChain: 3,
    character: 'ember',
    ...over,
  };
}

beforeEach(() => {
  resetProfileForTests();
});

describe('sanitizeProfile (AC-1)', () => {
  it('gives the default record for garbage', () => {
    for (const bad of [undefined, null, 7, 'x', [], {}]) {
      expect(sanitizeProfile(bad)).toEqual(defaultProfile());
    }
  });

  it('repairs the spec corrupt record field by field', () => {
    const out = sanitizeProfile({
      xp: -5,
      owned: ['table:moon'],
      equipped: { cardBack: 'circuit' },
    });
    expect(out.xp).toBe(0);
    expect(out.owned).toEqual([...STARTERS]);
    expect(out.equipped).toEqual({ cardBack: 'blitz', table: 'neonGrid' });
  });

  it('keeps valid fields while one breaks, and trims fresh to owned', () => {
    const out = sanitizeProfile({
      xp: 150,
      owned: [...STARTERS, 'character:glitch', 'cardBack:circuit', 'cardBack:circuit'],
      equipped: { cardBack: 'circuit', table: 'deepTide' },
      fresh: ['cardBack:circuit', 'table:deepTide', 'nope'],
      tutorialRewarded: 'yes',
      stats: { matches: 4, wins: -1, winsByCharacter: { ember: 2, glitch: 'x' } },
    });
    expect(out.xp).toBe(150);
    expect(out.owned).toEqual([...STARTERS, 'character:glitch', 'cardBack:circuit']);
    expect(out.equipped).toEqual({ cardBack: 'circuit', table: 'neonGrid' });
    expect(out.fresh).toEqual(['cardBack:circuit']);
    expect(out.tutorialRewarded).toBe(false);
    expect(out.stats.matches).toBe(4);
    expect(out.stats.wins).toBe(0);
    expect(out.stats.winsByCharacter).toEqual({ frostbyte: 0, ember: 2, glitch: 0, aegis: 0 });
  });

  it('adds any item the level has reached but owned is missing', () => {
    const out = sanitizeProfile({ xp: 600, owned: [] });
    expect(out.owned).toEqual([
      ...STARTERS,
      'character:glitch',
      'cardBack:circuit',
      'table:rooftop',
    ]);
  });

  it('always holds its invariants', () => {
    fc.assert(
      fc.property(fc.anything(), (stored) => {
        const out = sanitizeProfile(stored);
        for (const id of STARTERS) expect(out.owned).toContain(id);
        expect(new Set(out.owned).size).toBe(out.owned.length);
        expect(out.fresh.every((id) => out.owned.includes(id))).toBe(true);
        expect(out.owned).toContain(`cardBack:${out.equipped.cardBack}`);
        expect(out.owned).toContain(`table:${out.equipped.table}`);
        expect(Number.isInteger(out.xp) && out.xp >= 0).toBe(true);
      }),
    );
  });
});

describe('awards (AC-3, AC-5, AC-6)', () => {
  it('crosses levels 2 and 3 in one write (the spec happy path, after the tutorial)', () => {
    const kv = fakeKv();
    const { profileStore: store } = load(kv);
    store.getState().awardTutorial();
    store.getState().markSeen(['character:glitch']);
    const award = store.getState().awardMatch(win());
    expect(award).toMatchObject({
      total: 200,
      xpBefore: 40,
      xpAfter: 240,
      levelBefore: 2,
      levelAfter: 3,
      unlocked: ['cardBack:circuit'],
    });
    const saved = JSON.parse(kv.map.get(PROFILE_KEY) ?? '{}') as { state: Record<string, unknown> };
    expect(saved.state).toMatchObject({
      xp: 240,
      fresh: ['cardBack:circuit'],
      stats: {
        matches: 1,
        wins: 1,
        bestChain: 3,
        slams: 1,
        powersFired: 1,
        winsByCharacter: { ember: 1 },
      },
    });
  });

  it('counts a Classic win in wins only', () => {
    const { record } = applyMatchAward(defaultProfile(), win({ mode: 'classic', character: null }));
    expect(record.stats.wins).toBe(1);
    expect(Object.values(record.stats.winsByCharacter).every((n) => n === 0)).toBe(true);
  });

  it('keeps bestChain as the max and never shrinks owned', () => {
    let record = applyMatchAward(defaultProfile(), win({ longestChain: 5 })).record;
    record = applyMatchAward(
      record,
      win({ longestChain: 2, place: 4, rivalPlaces: [1, 2, 3] }),
    ).record;
    expect(record.stats.bestChain).toBe(5);
    expect(record.stats.wins).toBe(1);
    expect(record.stats.matches).toBe(2);
    expect(record.owned).toEqual(expect.arrayContaining([...STARTERS, 'character:glitch']));
  });

  it('unlocks every level of the track across a long run', () => {
    let record = defaultProfile();
    for (let i = 0; i < 20; i += 1) record = applyMatchAward(record, win()).record;
    expect(new Set(record.owned)).toEqual(new Set(UNLOCK_TRACK.flat()));
  });

  it('leaves one profile breadcrumb per award (AC-18)', () => {
    const spy = jest.spyOn(sentry, 'addBreadcrumb');
    profileStore.getState().awardMatch(win());
    const crumbs = spy.mock.calls.filter(([category]) => category === 'profile');
    expect(crumbs).toHaveLength(1);
    expect(crumbs[0]?.[2]).toEqual({
      total: 200,
      levelBefore: 1,
      levelAfter: 2,
      unlocked: ['character:glitch'],
    });
    spy.mockRestore();
  });
});

describe('tutorial award (AC-7, store part)', () => {
  it('grants 40 once, reaching level 2 and Glitch', () => {
    const first = profileStore.getState().awardTutorial();
    expect(first).toMatchObject({ total: 40, levelAfter: 2, unlocked: ['character:glitch'] });
    expect(profileStore.getState().tutorialRewarded).toBe(true);
    expect(profileStore.getState().awardTutorial()).toBeNull();
    expect(profileStore.getState().xp).toBe(40);
  });
});

describe('equip, markSeen and reset', () => {
  it('equips only owned items', () => {
    profileStore.getState().equip('cardBack', 'circuit');
    expect(profileStore.getState().equipped.cardBack).toBe('blitz');
    profileStore.getState().awardMatch(win());
    profileStore.getState().awardMatch(win());
    profileStore.getState().equip('cardBack', 'circuit');
    expect(profileStore.getState().equipped.cardBack).toBe('circuit');
  });

  it('equips a whole look in one write, keeping a slot whose item is not owned (AC-12)', () => {
    profileStore.getState().awardMatch(win());
    profileStore.getState().awardMatch(win());
    const writes = jest.fn();
    const stop = profileStore.subscribe(writes);
    profileStore.getState().equipLook({ cardBack: 'circuit', table: 'rooftop' });
    stop();
    expect(writes).toHaveBeenCalledTimes(1);
    expect(profileStore.getState().equipped).toEqual({ cardBack: 'circuit', table: 'neonGrid' });
  });

  it('writes nothing when the look is already equipped', () => {
    const writes = jest.fn();
    const stop = profileStore.subscribe(writes);
    profileStore.getState().equipLook({ cardBack: 'blitz', table: 'neonGrid' });
    stop();
    expect(writes).not.toHaveBeenCalled();
  });

  it('removes seen ids from fresh', () => {
    profileStore.getState().awardMatch(win());
    profileStore.getState().awardMatch(win());
    profileStore.getState().markSeen(['character:glitch']);
    expect(profileStore.getState().fresh).toEqual(['cardBack:circuit']);
  });

  it('restores the default record on dev reset (AC-19)', () => {
    profileStore.getState().awardMatch(win());
    profileStore.getState().resetForDev();
    const s = profileStore.getState();
    expect({
      xp: s.xp,
      owned: s.owned,
      equipped: s.equipped,
      fresh: s.fresh,
      tutorialRewarded: s.tutorialRewarded,
      stats: s.stats,
    }).toEqual(defaultProfile());
  });

  it('jumps to the start of a level on dev set level (AC-19)', () => {
    profileStore.getState().setLevelForDev(5);
    let s = profileStore.getState();
    expect(s.xp).toBe(1000);
    expect(s.owned).toEqual([...STARTERS, ...UNLOCK_TRACK.slice(1, 5).flat()]);
    expect(s.fresh).toEqual(UNLOCK_TRACK.slice(1, 5).flat());

    profileStore.getState().equip('table', 'rooftop');
    profileStore.getState().setLevelForDev(3);
    s = profileStore.getState();
    expect(s.xp).toBe(240);
    expect(s.owned).toEqual([...STARTERS, 'character:glitch', 'cardBack:circuit']);
    expect(s.fresh).toEqual(['character:glitch', 'cardBack:circuit']);
    // Rooftop (level 4) is gone, so the table falls back to the default.
    expect(s.equipped.table).toBe('neonGrid');
  });

  it('keeps stats and the tutorial flag on dev set level', () => {
    profileStore.getState().awardTutorial();
    profileStore.getState().awardMatch(win());
    const before = profileStore.getState().stats;
    profileStore.getState().setLevelForDev(9);
    expect(profileStore.getState().stats).toEqual(before);
    expect(profileStore.getState().tutorialRewarded).toBe(true);
    expect(profileStore.getState().xp).toBe(3960);
  });
});

describe('restart (AC-1)', () => {
  it('keeps xp, owned and equipped across a cold launch', () => {
    const kv = fakeKv();
    const first = load(kv).profileStore;
    first.getState().awardMatch(win());
    first.getState().awardMatch(win());
    first.getState().equip('cardBack', 'circuit');
    const second = load(kv).profileStore.getState();
    expect(second.xp).toBe(400);
    expect(second.owned).toEqual([...STARTERS, 'character:glitch', 'cardBack:circuit']);
    expect(second.equipped.cardBack).toBe('circuit');
  });

  it('sanitizes a broken saved record on load and never throws', () => {
    const kv = fakeKv({
      [PROFILE_KEY]: JSON.stringify({ state: { xp: 'lots', owned: 4, fresh: null }, version: 1 }),
    });
    const s = load(kv).profileStore.getState();
    expect(s.xp).toBe(0);
    expect(s.owned).toEqual([...STARTERS]);
  });

  it('survives a storage fault on write', () => {
    const kv = fakeKv();
    kv.set = () => {
      throw new Error('disk full');
    };
    const store = load(kv).profileStore;
    expect(() => store.getState().awardMatch(win())).not.toThrow();
    expect(store.getState().xp).toBe(200);
  });
});

describe('progression events (spec 0017 AC-10)', () => {
  beforeEach(() => resetProfileForTests());

  it('the tutorial award sends level_up and one unlock_earned with source tutorial', () => {
    const track = jest.spyOn(analytics, 'track').mockImplementation(() => undefined);
    profileStore.getState().awardTutorial();
    expect(track.mock.calls.map(([e]) => e)).toEqual([
      { name: 'level_up', props: { level_before: 1, level_after: 2 } },
      { name: 'unlock_earned', props: { unlock: 'character:glitch', source: 'tutorial' } },
    ]);
    track.mockRestore();
  });

  it('a match crossing several levels sends one level_up, and one event per unlock', () => {
    const track = jest.spyOn(analytics, 'track').mockImplementation(() => undefined);
    // A Hard win from a fresh profile jumps from level 1 past level 2.
    const award = profileStore.getState().awardMatch(win({ difficulty: 'hard' }));
    expect(award.levelAfter - award.levelBefore).toBeGreaterThanOrEqual(2);
    expect(award.unlocked.length).toBeGreaterThanOrEqual(2);
    expect(track.mock.calls.map(([e]) => e)).toEqual([
      {
        name: 'level_up',
        props: { level_before: award.levelBefore, level_after: award.levelAfter },
      },
      ...award.unlocked.map((unlock) => ({
        name: 'unlock_earned',
        props: { unlock, source: 'match' },
      })),
    ]);
    track.mockRestore();
  });

  it('an award with no level gain sends nothing', () => {
    profileStore.getState().awardTutorial();
    const track = jest.spyOn(analytics, 'track').mockImplementation(() => undefined);
    const award = profileStore
      .getState()
      .awardMatch(win({ mode: 'classic', difficulty: 'easy', place: 4, rivalPlaces: [1, 2, 3] }));
    expect(award.levelAfter).toBe(award.levelBefore);
    expect(track).not.toHaveBeenCalled();
    track.mockRestore();
  });
});
