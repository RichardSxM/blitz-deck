// Who gets which character (spec 0008 AC-8). Pure: the same seed and params always give the
// same characters, so a match replays from `(seed, params, moves)`.

import { botProfile } from '@/bots/roster';
import type { BotId } from '@/bots/types';
import { CHARACTER_IDS, deriveSeed, randInt, seedRng, type CharacterId } from '@/engine';

import type { CharacterPick, MatchMode } from './params';

/** The characters' own stream id: distinct from the seat streams (0 to 3) and `LINEUP_STREAM`. */
export const CHARACTER_STREAM = 0x63686172;

/**
 * Seat 0 takes `character`, or a uniform pick when it is `random`. Then seats 1 to 3, in
 * order, take their bot's favorite if still free, else a uniform pick from the free ones.
 * Classic gives every seat null.
 */
export function resolveCharacters(
  seed: number,
  mode: MatchMode,
  character: CharacterPick,
  lineup: readonly BotId[],
): (CharacterId | null)[] {
  if (mode !== 'blitz') return Array.from({ length: lineup.length + 1 }, () => null);
  const rng = seedRng(deriveSeed(seed, CHARACTER_STREAM));
  const free = [...CHARACTER_IDS];
  const take = (id: CharacterId): CharacterId => {
    free.splice(free.indexOf(id), 1);
    return id;
  };
  const pickRandom = (): CharacterId => take(free[randInt(rng, free.length)] as CharacterId);

  const out: CharacterId[] = [character === 'random' ? pickRandom() : take(character)];
  for (const id of lineup) {
    const favorite = botProfile(id).favorite;
    out.push(favorite !== null && free.includes(favorite) ? take(favorite) : pickRandom());
  }
  return out;
}
