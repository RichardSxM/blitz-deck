// The profile store (spec 0015, Data model sketch): your XP, owned and equipped items, the NEW
// list and lifetime stats, in one record under the MMKV key `profile.v1`. Every award is one
// write (XP, stats, owned and fresh together). Level, progress and win rate are derived, never
// saved. In Expo Go (memory storage) it resets on reload.

import { useStore } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { createStore } from 'zustand/vanilla';

import { CHARACTER_IDS, type CharacterId } from '@/engine';
import {
  CARD_BACK_IDS,
  isUnlockId,
  levelOf,
  matchXp,
  STARTERS,
  TABLE_THEME_IDS,
  unlocksBetween,
  xpToReach,
  type CardBackId,
  type MatchXpInput,
  type TableThemeId,
  type UnlockId,
  type XpLine,
} from '@/match/progression';
import { track } from '@/services/analytics';
import { addBreadcrumb } from '@/services/sentry';

import { kvStorage, setKeyValueForTests } from './persist';

export interface ProfileStats {
  matches: number;
  wins: number;
  bestChain: number;
  slams: number;
  powersFired: number;
  winsByCharacter: Record<CharacterId, number>;
}

export interface ProfileRecord {
  xp: number;
  owned: UnlockId[];
  equipped: { cardBack: CardBackId; table: TableThemeId };
  fresh: UnlockId[];
  tutorialRewarded: boolean;
  stats: ProfileStats;
}

/** One award, kept in `matchStore.result.award` or `coachStore.tutorialAward`. Plain JSON. */
export interface AwardResult {
  lines: XpLine[];
  multiplier: number;
  total: number;
  xpBefore: number;
  xpAfter: number;
  levelBefore: number;
  levelAfter: number;
  unlocked: UnlockId[];
}

/** A finished match's award input: the XP input, plus what only the stats need. */
export interface MatchAwardInput extends MatchXpInput {
  /** Your longest play (`longestChain`), for `bestChain`. */
  longestChain: number;
  /** Your resolved character, null in Classic. */
  character: CharacterId | null;
}

export type EquipSlot = 'cardBack' | 'table';

export interface ProfileState extends ProfileRecord {
  awardMatch: (input: MatchAwardInput) => AwardResult;
  /** Null when the tutorial was already rewarded (AC-7). */
  awardTutorial: () => AwardResult | null;
  /**
   * Spec 0018 AC-6: the reward ad grants `old.total` again and returns the combined award.
   * Null (no write) when `old.total <= 0`.
   */
  awardBonus: (old: AwardResult) => AwardResult | null;
  equip: (slot: EquipSlot, id: CardBackId | TableThemeId) => void;
  /** AC-12: the locker's Equip, both slots in one write. An unowned item keeps its slot. */
  equipLook: (look: ProfileRecord['equipped']) => void;
  markSeen: (ids: readonly UnlockId[]) => void;
  resetForDev: () => void;
  /** Dev only (AC-19): jump to the start of `level`; see `applyDevLevel`. */
  setLevelForDev: (level: number) => void;
  /** Dev only (spec 0018 AC-17, `/dev/ads`): set the finished match count. */
  setMatchesForDev: (matches: number) => void;
}

export const PROFILE_KEY = 'profile.v1';
export const PROFILE_VERSION = 1;
/** AC-7: the tutorial's one time reward, which reaches level 2. */
export const TUTORIAL_XP = 40;

function zeroByCharacter(): Record<CharacterId, number> {
  return Object.fromEntries(CHARACTER_IDS.map((id) => [id, 0])) as Record<CharacterId, number>;
}

export function defaultProfile(): ProfileRecord {
  return {
    xp: 0,
    owned: [...STARTERS],
    equipped: { cardBack: 'blitz', table: 'neonGrid' },
    fresh: [],
    tutorialRewarded: false,
    stats: {
      matches: 0,
      wins: 0,
      bestChain: 0,
      slams: 0,
      powersFired: 0,
      winsByCharacter: zeroByCharacter(),
    },
  };
}

// ---------------------------------------------------------------------------
// Sanitize (AC-1): each field on its own, so one broken field never resets the rest.

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

function wholeOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

function unlockList(value: unknown): UnlockId[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(isUnlockId))];
}

export function sanitizeProfile(stored: unknown): ProfileRecord {
  const base = defaultProfile();
  const record = asRecord(stored);
  const xp = wholeOr(record.xp, base.xp);

  // Starters, stored items, and every item your level has reached (sanitize repairs any gap).
  const owned = [
    ...new Set([...STARTERS, ...unlockList(record.owned), ...unlocksBetween(1, levelOf(xp))]),
  ];

  const equippedIn = asRecord(record.equipped);
  const back = equippedIn.cardBack;
  const table = equippedIn.table;
  const equipped = {
    cardBack:
      (CARD_BACK_IDS as readonly unknown[]).includes(back) &&
      owned.includes(`cardBack:${back as CardBackId}`)
        ? (back as CardBackId)
        : base.equipped.cardBack,
    table:
      (TABLE_THEME_IDS as readonly unknown[]).includes(table) &&
      owned.includes(`table:${table as TableThemeId}`)
        ? (table as TableThemeId)
        : base.equipped.table,
  };

  const fresh = unlockList(record.fresh).filter((id) => owned.includes(id));

  const statsIn = asRecord(record.stats);
  const byCharacterIn = asRecord(statsIn.winsByCharacter);
  const winsByCharacter = zeroByCharacter();
  for (const id of CHARACTER_IDS) winsByCharacter[id] = wholeOr(byCharacterIn[id], 0);

  return {
    xp,
    owned,
    equipped,
    fresh,
    tutorialRewarded:
      typeof record.tutorialRewarded === 'boolean'
        ? record.tutorialRewarded
        : base.tutorialRewarded,
    stats: {
      matches: wholeOr(statsIn.matches, 0),
      wins: wholeOr(statsIn.wins, 0),
      bestChain: wholeOr(statsIn.bestChain, 0),
      slams: wholeOr(statsIn.slams, 0),
      powersFired: wholeOr(statsIn.powersFired, 0),
      winsByCharacter,
    },
  };
}

// ---------------------------------------------------------------------------
// Pure awards: the store's actions apply these in one write.

function grant(
  record: ProfileRecord,
  gain: Pick<AwardResult, 'lines' | 'multiplier' | 'total'>,
): { owned: UnlockId[]; fresh: UnlockId[]; award: AwardResult } {
  const xpBefore = record.xp;
  const xpAfter = xpBefore + gain.total;
  const levelBefore = levelOf(xpBefore);
  const levelAfter = levelOf(xpAfter);
  // AC-6: every crossed level's items. `owned` never shrinks.
  const unlocked = unlocksBetween(levelBefore, levelAfter).filter(
    (id) => !record.owned.includes(id),
  );
  return {
    owned: [...record.owned, ...unlocked],
    fresh: [...record.fresh, ...unlocked.filter((id) => !record.fresh.includes(id))],
    award: { ...gain, xpBefore, xpAfter, levelBefore, levelAfter, unlocked },
  };
}

/** AC-3, AC-5, AC-6: the record after a finished match, and what it earned. */
export function applyMatchAward(
  record: ProfileRecord,
  input: MatchAwardInput,
): { record: ProfileRecord; award: AwardResult } {
  const xp = matchXp(input);
  const { owned, fresh, award } = grant(record, xp);
  const won = input.place === 1;
  const s = record.stats;
  const winsByCharacter = { ...s.winsByCharacter };
  // Classic wins count in `wins` only (AC-5).
  if (won && input.mode === 'blitz' && input.character !== null) {
    winsByCharacter[input.character] += 1;
  }
  return {
    award,
    record: {
      ...record,
      xp: award.xpAfter,
      owned,
      fresh,
      stats: {
        matches: s.matches + 1,
        wins: s.wins + (won ? 1 : 0),
        bestChain: Math.max(s.bestChain, Math.max(0, Math.floor(input.longestChain))),
        slams: s.slams + Math.max(0, Math.floor(input.slams)),
        powersFired: s.powersFired + Math.max(0, Math.floor(input.powersFired)),
        winsByCharacter,
      },
    },
  };
}

/** AC-7: 40 XP once; null when already rewarded. */
export function applyTutorialAward(
  record: ProfileRecord,
): { record: ProfileRecord; award: AwardResult } | null {
  if (record.tutorialRewarded) return null;
  const { owned, fresh, award } = grant(record, {
    lines: [{ key: 'finished', xp: TUTORIAL_XP }],
    multiplier: 1,
    total: TUTORIAL_XP,
  });
  return {
    award,
    record: { ...record, xp: award.xpAfter, owned, fresh, tutorialRewarded: true },
  };
}

/**
 * Spec 0018 AC-6: the reward ad's bonus. Grants `old.total` again (so levels and unlocks happen
 * as usual) and returns the combined award: the old lines plus `adBonus`, the old `xpBefore` and
 * `levelBefore`, the new `xpAfter` and `levelAfter`, and the unlocks of both. `grant` is the bonus
 * on its own (for the breadcrumb and events). Null when there is nothing to double.
 */
export function applyBonusAward(
  record: ProfileRecord,
  old: AwardResult,
): { record: ProfileRecord; award: AwardResult; grant: AwardResult } | null {
  const bonus = Math.floor(old.total);
  if (!(bonus > 0)) return null;
  const { owned, fresh, award } = grant(record, {
    lines: [{ key: 'adBonus', xp: bonus }],
    multiplier: 1,
    total: bonus,
  });
  return {
    grant: award,
    award: {
      lines: [...old.lines, { key: 'adBonus', xp: bonus }],
      multiplier: old.multiplier,
      total: old.total + bonus,
      xpBefore: old.xpBefore,
      levelBefore: old.levelBefore,
      xpAfter: award.xpAfter,
      levelAfter: award.levelAfter,
      unlocked: [...old.unlocked, ...award.unlocked.filter((id) => !old.unlocked.includes(id))],
    },
    record: { ...record, xp: award.xpAfter, owned, fresh },
  };
}

/**
 * Dev only (AC-19): the record at exactly the start of `level`. XP lands on the level's
 * threshold and `owned` becomes that level's items (so going down takes items back). Newly
 * gained items are marked fresh, equipped items you no longer own fall back to the defaults,
 * and stats and the tutorial flag are kept.
 */
export function applyDevLevel(record: ProfileRecord, level: number): ProfileRecord {
  const xp = xpToReach(level);
  const owned = [...STARTERS, ...unlocksBetween(1, levelOf(xp))];
  const gained = owned.filter((id) => !record.owned.includes(id));
  const fresh = [...record.fresh, ...gained].filter(
    (id, i, all) => owned.includes(id) && all.indexOf(id) === i,
  );
  const base = defaultProfile().equipped;
  const equipped = {
    cardBack: owned.includes(`cardBack:${record.equipped.cardBack}`)
      ? record.equipped.cardBack
      : base.cardBack,
    table: owned.includes(`table:${record.equipped.table}`) ? record.equipped.table : base.table,
  };
  return { ...record, xp, owned, fresh, equipped };
}

function recordOf(s: ProfileRecord): ProfileRecord {
  return {
    xp: s.xp,
    owned: s.owned,
    equipped: s.equipped,
    fresh: s.fresh,
    tutorialRewarded: s.tutorialRewarded,
    stats: s.stats,
  };
}

/**
 * AC-18: one breadcrumb per award. Spec 0017 AC-10: beside it, one `level_up` for any level
 * gain (even several levels at once) and one `unlock_earned` per unlock.
 */
function crumb(kind: 'match' | 'tutorial', award: AwardResult): void {
  addBreadcrumb('profile', `${kind} award`, {
    total: award.total,
    levelBefore: award.levelBefore,
    levelAfter: award.levelAfter,
    unlocked: award.unlocked,
  });
  if (award.levelAfter > award.levelBefore) {
    track({
      name: 'level_up',
      props: { level_before: award.levelBefore, level_after: award.levelAfter },
    });
  }
  for (const unlock of award.unlocked) {
    track({ name: 'unlock_earned', props: { unlock, source: kind } });
  }
}

/** The one profile store. The match runner awards; Home, the result panel and Profile read. */
export const profileStore = createStore<ProfileState>()(
  persist(
    (set, get) => ({
      ...defaultProfile(),
      awardMatch: (input) => {
        const next = applyMatchAward(recordOf(get()), input);
        set(next.record);
        crumb('match', next.award);
        return next.award;
      },
      awardTutorial: () => {
        const next = applyTutorialAward(recordOf(get()));
        if (!next) return null;
        set(next.record);
        crumb('tutorial', next.award);
        return next.award;
      },
      awardBonus: (old) => {
        const next = applyBonusAward(recordOf(get()), old);
        if (!next) return null;
        set(next.record);
        crumb('match', next.grant);
        return next.award;
      },
      equip: (slot, id) => {
        const s = get();
        if (!s.owned.includes(`${slot}:${id}` as UnlockId)) return;
        if (s.equipped[slot] === id) return;
        set({ equipped: { ...s.equipped, [slot]: id } });
      },
      equipLook: (look) => {
        const s = get();
        const next = {
          cardBack: s.owned.includes(`cardBack:${look.cardBack}`)
            ? look.cardBack
            : s.equipped.cardBack,
          table: s.owned.includes(`table:${look.table}`) ? look.table : s.equipped.table,
        };
        if (next.cardBack === s.equipped.cardBack && next.table === s.equipped.table) return;
        set({ equipped: next });
      },
      markSeen: (ids) => {
        const s = get();
        if (!ids.some((id) => s.fresh.includes(id))) return;
        set({ fresh: s.fresh.filter((id) => !ids.includes(id)) });
      },
      resetForDev: () => set(defaultProfile()),
      setLevelForDev: (level) => set(applyDevLevel(recordOf(get()), level)),
      setMatchesForDev: (matches) =>
        set({ stats: { ...get().stats, matches: Math.max(0, Math.floor(matches)) } }),
    }),
    {
      name: PROFILE_KEY,
      version: PROFILE_VERSION,
      storage: createJSONStorage(() => kvStorage),
      partialize: (s): ProfileRecord => recordOf(s),
      // An older version: keep what is valid, default the rest.
      migrate: (persisted) => sanitizeProfile(persisted),
      // Same version but a missing or broken field: default that field alone.
      merge: (persisted, current) =>
        persisted === undefined ? current : { ...current, ...sanitizeProfile(persisted) },
    },
  ),
);

/** Test only: a fresh memory storage and the default record. Returns the backing map. */
export function resetProfileForTests(): Map<string, string> {
  const map = new Map<string, string>();
  setKeyValueForTests({
    getString: (key) => map.get(key),
    set: (key, value) => void map.set(key, value),
    remove: (key) => map.delete(key),
  });
  profileStore.setState(defaultProfile());
  return map;
}

export function useProfile<T>(selector: (state: ProfileState) => T): T {
  return useStore(profileStore, selector);
}
