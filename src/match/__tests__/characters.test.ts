// Spec 0008 AC-8: who gets which character. Pure: the same seed and params always give the
// same characters; bots take their favorite when it is free.
import * as fc from 'fast-check';

import { LINEUP_STREAM } from '@/bots/roster';
import type { BotId } from '@/bots/types';
import { CHARACTER_IDS } from '@/engine';

import { CHARACTER_STREAM, resolveCharacters } from '../characters';
import type { CharacterPick } from '../params';

const LINEUP: BotId[] = ['volt', 'nova', 'pixel'];
const PICKS: CharacterPick[] = ['random', ...CHARACTER_IDS];

describe('resolveCharacters (AC-8)', () => {
  it('uses its own stream, distinct from the seat streams and the lineup', () => {
    expect(CHARACTER_STREAM).not.toBe(LINEUP_STREAM);
    expect(CHARACTER_STREAM).toBeGreaterThan(3);
    expect(CHARACTER_STREAM >>> 0).toBe(CHARACTER_STREAM);
  });

  it('gives every seat null in Classic', () => {
    expect(resolveCharacters(9, 'classic', 'aegis', LINEUP)).toEqual([null, null, null, null]);
    expect(resolveCharacters(9, 'classic', 'random', ['nova'])).toEqual([null, null]);
  });

  it('seats you with your pick, then each bot with its favorite when free', () => {
    expect(resolveCharacters(1, 'blitz', 'ember', LINEUP).slice(0, 3)).toEqual([
      'ember',
      'frostbyte',
      'aegis',
    ]);
    // You took Volt's favorite: Volt gets a random free one, never yours.
    const taken = resolveCharacters(1, 'blitz', 'frostbyte', LINEUP);
    expect(taken[0]).toBe('frostbyte');
    expect(taken[1]).not.toBe('frostbyte');
  });

  it('is deterministic, unique per table, and always fills every seat', () => {
    fc.assert(
      fc.property(
        fc.nat({ max: 0xffff_ffff }),
        fc.constantFrom(...PICKS),
        fc.shuffledSubarray(LINEUP, { minLength: 1, maxLength: 3 }),
        (seed, pick, lineup) => {
          const a = resolveCharacters(seed, 'blitz', pick, lineup);
          expect(resolveCharacters(seed, 'blitz', pick, lineup)).toEqual(a);
          expect(a).toHaveLength(lineup.length + 1);
          expect(a.every((id) => id !== null && CHARACTER_IDS.includes(id))).toBe(true);
          expect(new Set(a).size).toBe(a.length);
          if (pick !== 'random') expect(a[0]).toBe(pick);
          // A bot gets its favorite whenever no earlier seat took it.
          lineup.forEach((bot, i) => {
            const favorite = bot === 'volt' ? 'frostbyte' : bot === 'nova' ? 'aegis' : null;
            if (favorite && !a.slice(0, i + 1).includes(favorite)) {
              expect(a[i + 1]).toBe(favorite);
            }
          });
        },
      ),
      { numRuns: 300 },
    );
  });

  it('spreads a random pick across all four characters', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 64; seed++) {
      seen.add(resolveCharacters(seed, 'blitz', 'random', LINEUP)[0] ?? '');
    }
    expect([...seen].sort()).toEqual([...CHARACTER_IDS].sort());
  });
});
