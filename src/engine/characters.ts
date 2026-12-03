// The character roster and its powers (spec 0008 AC-1). Rules data only: names, colors and
// icons are looks, and live in `src/ui/theme/tokens.ts`.

export type CharacterId = 'frostbyte' | 'ember' | 'glitch' | 'aegis';
export type PowerId = 'freeze' | 'wildfire' | 'steal' | 'shield';

/** Every character, in roster order. */
export const CHARACTER_IDS: readonly CharacterId[] = ['frostbyte', 'ember', 'glitch', 'aegis'];

/** One power per character. */
export const CHARACTERS: Readonly<Record<CharacterId, { readonly powerId: PowerId }>> = {
  frostbyte: { powerId: 'freeze' },
  ember: { powerId: 'wildfire' },
  glitch: { powerId: 'steal' },
  aegis: { powerId: 'shield' },
};

export function isCharacterId(value: unknown): value is CharacterId {
  return typeof value === 'string' && (CHARACTER_IDS as readonly string[]).includes(value);
}

export function powerOf(id: CharacterId): PowerId {
  return CHARACTERS[id].powerId;
}

/**
 * The balance arena's seating (spec 0008 AC-22): seat i takes `CHARACTER_IDS[(i + seed) % 4]`,
 * so over many seeds each character sits in every seat equally.
 */
export function rotateCharacters(seed: number, seats: number): CharacterId[] {
  const n = CHARACTER_IDS.length;
  return Array.from({ length: seats }, (_, i) => CHARACTER_IDS[(i + seed) % n] as CharacterId);
}
