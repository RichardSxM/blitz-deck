// `/match` route params (spec 0004, AC-1; spec 0005, AC-2; spec 0007, AC-5).

import { isDifficulty } from '@/bots/roster';
import type { Difficulty } from '@/bots/types';

/** Classic is Release 1's plain game; Blitz turns on every built twist (spec 0007, AC-3). */
export type MatchMode = 'classic' | 'blitz';

export const MATCH_MODES: readonly MatchMode[] = ['classic', 'blitz'];

export function isMatchMode(value: unknown): value is MatchMode {
  return value === 'classic' || value === 'blitz';
}

export interface MatchParams {
  seats: 2 | 3 | 4;
  seed?: number;
  difficulty: Difficulty;
  mode: MatchMode;
}

type Raw = string | string[] | undefined;

const MAX_U32 = 0xffff_ffff;

function first(value: Raw): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * `seats` must be exactly '2', '3' or '4', else 4. `seed` must be a u32 in digits, else dropped.
 * `difficulty` must be exactly 'easy', 'normal' or 'hard', else 'normal'. `mode` must be exactly
 * 'classic' or 'blitz', else 'classic'.
 */
export function parseMatchParams(params: {
  seats?: Raw;
  seed?: Raw;
  difficulty?: Raw;
  mode?: Raw;
}): MatchParams {
  const rawSeats = first(params.seats);
  const seats = rawSeats === '2' ? 2 : rawSeats === '3' ? 3 : 4;
  const rawDifficulty = first(params.difficulty);
  const difficulty = isDifficulty(rawDifficulty) ? rawDifficulty : 'normal';
  const rawMode = first(params.mode);
  const mode = isMatchMode(rawMode) ? rawMode : 'classic';
  const rawSeed = first(params.seed);
  if (rawSeed !== undefined && /^\d+$/.test(rawSeed)) {
    const seed = Number(rawSeed);
    if (seed <= MAX_U32) return { seats, seed, difficulty, mode };
  }
  return { seats, difficulty, mode };
}
