// `/match` route params (spec 0004, AC-1; spec 0005, AC-2; spec 0007, AC-5).

import { isDifficulty } from '@/bots/roster';
import type { Difficulty } from '@/bots/types';
import { isCharacterId, type CharacterId } from '@/engine';

/** Classic is Release 1's plain game; Blitz turns on every built twist (spec 0007, AC-3). */
export type MatchMode = 'classic' | 'blitz';

export const MATCH_MODES: readonly MatchMode[] = ['classic', 'blitz'];

export function isMatchMode(value: unknown): value is MatchMode {
  return value === 'classic' || value === 'blitz';
}

/** Your character pick (spec 0008 AC-9): a character, or a fresh random one each match. */
export type CharacterPick = CharacterId | 'random';

export function isCharacterPick(value: unknown): value is CharacterPick {
  return value === 'random' || isCharacterId(value);
}

export interface MatchParams {
  seats: 2 | 3 | 4;
  seed?: number;
  difficulty: Difficulty;
  mode: MatchMode;
  character: CharacterPick;
}

type Raw = string | string[] | undefined;

const MAX_U32 = 0xffff_ffff;

function first(value: Raw): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * `seats` must be exactly '2', '3' or '4', else 4. `seed` must be a u32 in digits, else dropped.
 * `difficulty` must be exactly 'easy', 'normal' or 'hard', else 'normal'. `mode` must be exactly
 * 'classic' or 'blitz', else 'classic'. `character` must be 'random' or a character id, else
 * 'random' (spec 0008 AC-11).
 */
export function parseMatchParams(params: {
  seats?: Raw;
  seed?: Raw;
  difficulty?: Raw;
  mode?: Raw;
  character?: Raw;
}): MatchParams {
  const rawSeats = first(params.seats);
  const seats = rawSeats === '2' ? 2 : rawSeats === '3' ? 3 : 4;
  const rawDifficulty = first(params.difficulty);
  const difficulty = isDifficulty(rawDifficulty) ? rawDifficulty : 'normal';
  const rawMode = first(params.mode);
  const mode = isMatchMode(rawMode) ? rawMode : 'classic';
  const rawCharacter = first(params.character);
  const character = isCharacterPick(rawCharacter) ? rawCharacter : 'random';
  const rawSeed = first(params.seed);
  if (rawSeed !== undefined && /^\d+$/.test(rawSeed)) {
    const seed = Number(rawSeed);
    if (seed <= MAX_U32) return { seats, seed, difficulty, mode, character };
  }
  return { seats, difficulty, mode, character };
}
