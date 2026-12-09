// Meta progression (spec 0015): the level curve, the XP a finished match earns, the unlock track
// and the playable character pick. Pure: imports only `@/engine`, no timers, clocks or randomness,
// so it is fast to test and the curve simulation (AC-17) runs it headless.

import { CHARACTER_IDS, type CharacterId, type EngineEvent } from '@/engine';

export type CardBackId = 'blitz' | 'circuit' | 'afterglow' | 'arcadeToken';
export type TableThemeId = 'neonGrid' | 'rooftop' | 'deepTide' | 'copperLounge';
export type UnlockId =
  `character:${CharacterId}` | `cardBack:${CardBackId}` | `table:${TableThemeId}`;

/** Mirrors `MatchMode`, `Difficulty` and `CharacterPick`, kept local so this file imports only the engine. */
type Mode = 'classic' | 'blitz';
type XpDifficulty = 'easy' | 'normal' | 'hard';
type Pick = CharacterId | 'random';

export const CARD_BACK_IDS: readonly CardBackId[] = [
  'blitz',
  'circuit',
  'afterglow',
  'arcadeToken',
];
export const TABLE_THEME_IDS: readonly TableThemeId[] = [
  'neonGrid',
  'rooftop',
  'deepTide',
  'copperLounge',
];

// ---------------------------------------------------------------------------
// Level curve (AC-2)

function wholeAtLeast(value: number, min: number): number {
  return Number.isFinite(value) ? Math.max(min, Math.floor(value)) : min;
}

/**
 * The curve's shape: level 2 sits at the smallest award, then each step grows by `growth`.
 * Retuned 2026-12-07 from 100 and 20 after the AC-17 simulation unlocked everything in about
 * half an hour; with these, an hour of play lands level 7 to 9.
 */
export const CURVE = { base: 40, firstStep: 200, growth: 60 } as const;

/** Total XP to reach `level`: 0 for level 1, then 40, 240, 560, 1000, … (no cap). */
export function xpToReach(level: number): number {
  const n = wholeAtLeast(level, 1);
  if (n === 1) return 0;
  const k = n - 2;
  return CURVE.base + CURVE.firstStep * k + CURVE.growth * k * (k - 1);
}

/** The highest level whose threshold is at or under `xp`. */
export function levelOf(xp: number): number {
  const total = wholeAtLeast(xp, 0);
  let level = 1;
  while (xpToReach(level + 1) <= total) level += 1;
  return level;
}

export interface Progress {
  level: number;
  /** XP earned inside this level. */
  into: number;
  /** XP this level needs in all, from its start to the next level. */
  needed: number;
}

export function progressOf(xp: number): Progress {
  const total = wholeAtLeast(xp, 0);
  const level = levelOf(total);
  const start = xpToReach(level);
  return { level, into: total - start, needed: xpToReach(level + 1) - start };
}

// ---------------------------------------------------------------------------
// Match XP (AC-3)

/** The rules, in award order. Retune here (AC-17) and note the change in spec 0015. */
export const XP_RULES = {
  finished: 40,
  perRivalBeaten: 20,
  win: 30,
  perChain: 5,
  chainsCap: 25,
  perSlam: 10,
  slamsCap: 30,
  perPower: 10,
  powersCap: 20,
} as const;

/** The difficulty multiplier (spec 0015, Value sourcing). */
export const XP_DIFFICULTY: Readonly<Record<XpDifficulty, number>> = {
  easy: 1,
  normal: 1.25,
  hard: 1.5,
};

/** `adBonus` is the reward ad's line (spec 0018 AC-6), added after the match's own lines. */
export type XpLineKey = 'finished' | 'place' | 'win' | 'chains' | 'slams' | 'powers' | 'adBonus';

export interface XpLine {
  key: XpLineKey;
  xp: number;
}

export interface MatchXp {
  /** Only lines worth more than 0, in award order. */
  lines: XpLine[];
  /** 1 on Easy: the panel shows a multiplier line only above 1. */
  multiplier: number;
  total: number;
}

export interface MatchXpInput {
  mode: Mode;
  difficulty: XpDifficulty;
  /** Your place (1 is first; a shared place repeats). */
  place: number;
  /** Every rival's place. */
  rivalPlaces: readonly number[];
  /** Your chain plays (2 or more cards), winning slams and fires. Blitz only. */
  chains: number;
  slams: number;
  powersFired: number;
}

function count(n: number): number {
  return wholeAtLeast(n, 0);
}

export function matchXp(input: MatchXpInput): MatchXp {
  const R = XP_RULES;
  const blitz = input.mode === 'blitz';
  const beaten = input.rivalPlaces.filter((p) => p > input.place).length;
  const all: XpLine[] = [
    { key: 'finished', xp: R.finished },
    { key: 'place', xp: R.perRivalBeaten * beaten },
    { key: 'win', xp: input.place === 1 ? R.win : 0 },
    { key: 'chains', xp: blitz ? Math.min(R.chainsCap, R.perChain * count(input.chains)) : 0 },
    { key: 'slams', xp: blitz ? Math.min(R.slamsCap, R.perSlam * count(input.slams)) : 0 },
    {
      key: 'powers',
      xp: blitz ? Math.min(R.powersCap, R.perPower * count(input.powersFired)) : 0,
    },
  ];
  const lines = all.filter((l) => l.xp > 0);
  const subtotal = lines.reduce((sum, l) => sum + l.xp, 0);
  const multiplier = XP_DIFFICULTY[input.difficulty] ?? 1;
  // Halves round up; 1.25 and 1.5 are exact in binary, so there is no float drift here.
  return { lines, multiplier, total: Math.round(subtotal * multiplier) };
}

type MatchOver = Extract<EngineEvent, { type: 'matchOver' }>;

/** Builds the XP input for `seat` from the engine's `matchOver` event (spec 0015, Value sourcing). */
export function matchXpInputFrom(
  event: MatchOver,
  seat: number,
  mode: Mode,
  difficulty: XpDifficulty,
): MatchXpInput {
  const mine = event.result.find((p) => p.seat === seat);
  const stats = event.stats[seat];
  const place = mine?.place ?? event.result.length;
  return {
    mode,
    difficulty,
    place,
    rivalPlaces: event.result.filter((p) => p.seat !== seat).map((p) => p.place),
    chains: stats?.chains ?? 0,
    slams: stats?.slams ?? 0,
    powersFired: stats?.powersFired ?? 0,
  };
}

// ---------------------------------------------------------------------------
// Unlock track (AC-6)

export const STARTERS: readonly UnlockId[] = [
  'character:frostbyte',
  'character:ember',
  'cardBack:blitz',
  'table:neonGrid',
];

/** Index = level − 1. Every level from 2 to 9 adds at least one item (AC-17). */
export const UNLOCK_TRACK: readonly (readonly UnlockId[])[] = [
  STARTERS,
  ['character:glitch'],
  ['cardBack:circuit'],
  ['table:rooftop'],
  ['character:aegis'],
  ['cardBack:afterglow'],
  ['table:deepTide'],
  ['cardBack:arcadeToken'],
  ['table:copperLounge'],
];

/** The last level that unlocks something. */
export const TRACK_TOP = UNLOCK_TRACK.length;

const ALL_UNLOCKS: readonly UnlockId[] = UNLOCK_TRACK.flat();

export function isUnlockId(value: unknown): value is UnlockId {
  return typeof value === 'string' && (ALL_UNLOCKS as readonly string[]).includes(value);
}

/** Items of every level above `fromLevel` up to and including `toLevel`, in track order. */
export function unlocksBetween(fromLevel: number, toLevel: number): UnlockId[] {
  const from = wholeAtLeast(fromLevel, 0);
  const to = Math.min(wholeAtLeast(toLevel, 0), TRACK_TOP);
  const out: UnlockId[] = [];
  for (let level = from + 1; level <= to; level += 1) out.push(...(UNLOCK_TRACK[level - 1] ?? []));
  return out;
}

/** The level that unlocks `id`, or null for an unknown id. */
export function unlockLevel(id: string): number | null {
  const index = UNLOCK_TRACK.findIndex((items) => (items as readonly string[]).includes(id));
  return index === -1 ? null : index + 1;
}

// ---------------------------------------------------------------------------
// Characters (AC-13)

export function characterUnlock(id: CharacterId): UnlockId {
  return `character:${id}`;
}

/** The owned characters, in roster order. Never empty: an empty pool gives the starters. */
export function ownedCharacters(owned: readonly UnlockId[]): CharacterId[] {
  const pool = CHARACTER_IDS.filter((id) => owned.includes(characterUnlock(id)));
  return pool.length > 0
    ? pool
    : CHARACTER_IDS.filter((id) => STARTERS.includes(characterUnlock(id)));
}

/** A saved pick you do not own plays as Random, everywhere, through this one function. */
export function playablePick(pick: Pick, owned: readonly UnlockId[]): Pick {
  if (pick === 'random') return pick;
  return owned.includes(characterUnlock(pick)) ? pick : 'random';
}
