// The rivals and the table lineup (spec 0005, AC-1).

import { deriveSeed, seedRng, shuffle } from '../engine';
import type { BotId, BotProfile, Difficulty } from './types';

export const BOT_ROSTER: readonly BotProfile[] = [
  { id: 'volt', name: 'Volt', personality: 'aggressive', tag: 'Aggro', favorite: 'frostbyte' },
  { id: 'nova', name: 'Nova', personality: 'cautious', tag: 'Careful', favorite: 'aegis' },
  { id: 'pixel', name: 'Pixel', personality: 'chaotic', tag: 'Chaos', favorite: null },
];

export const BOT_IDS: readonly BotId[] = BOT_ROSTER.map((b) => b.id);

export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];

/** The lineup's own stream id: large, so it never collides with a seat stream (0 to 3). */
export const LINEUP_STREAM = 0x6c696e65;

export function isBotId(value: unknown): value is BotId {
  return typeof value === 'string' && (BOT_IDS as readonly string[]).includes(value);
}

export function isDifficulty(value: unknown): value is Difficulty {
  return typeof value === 'string' && (DIFFICULTIES as readonly string[]).includes(value);
}

export function botProfile(id: BotId): BotProfile {
  const profile = BOT_ROSTER.find((b) => b.id === id);
  if (!profile) throw new RangeError(`botProfile: unknown bot id ${String(id)}`);
  return profile;
}

/** A seeded shuffle of the three ids; the first `opponents` fill seats 1, 2, 3 in order. */
export function drawLineup(seed: number, opponents: 1 | 2 | 3): BotId[] {
  const rng = seedRng(deriveSeed(seed, LINEUP_STREAM));
  return shuffle(rng, [...BOT_IDS]).slice(0, opponents);
}
