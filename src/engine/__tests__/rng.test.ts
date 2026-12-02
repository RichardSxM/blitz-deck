// Golden vectors (spec 0002, RNG use): if any of these change, every saved replay breaks.
// Bump ENGINE_VERSION and update them only on purpose.

import { deriveSeed, nextFloat, nextU32, randInt, seedRng, shuffle } from '../rng';

describe('seeded RNG', () => {
  it('expands a seed with splitmix32 (golden)', () => {
    expect(seedRng(20261202)).toEqual([3880892479, 1517607952, 1745096038, 2544172634]);
  });

  it('produces the canonical sfc32 stream (golden)', () => {
    const s = seedRng(20261202);
    const first = [nextU32(s), nextU32(s), nextU32(s), nextU32(s), nextU32(s)];
    expect(first).toEqual([3647705769, 2586008943, 4161967488, 1247877586, 1576297647]);
  });

  it('shuffles with Fisher Yates (golden)', () => {
    expect(shuffle(seedRng(42), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9])).toEqual([
      0, 3, 8, 6, 2, 5, 1, 4, 9, 7,
    ]);
  });

  it('derives a separate stream per seat (golden)', () => {
    expect([0, 1, 2, 3].map((seat) => deriveSeed(20261202, seat))).toEqual([
      2787097068, 443726775, 568758777, 785217576,
    ]);
  });

  it('keeps the state as four u32 words', () => {
    const s = seedRng(0);
    for (let i = 0; i < 1000; i++) nextU32(s);
    for (const word of s) {
      expect(Number.isInteger(word)).toBe(true);
      expect(word).toBeGreaterThanOrEqual(0);
      expect(word).toBeLessThan(2 ** 32);
    }
  });

  it('randInt stays in range and covers every value', () => {
    const s = seedRng(7);
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const x = randInt(s, 3);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(3);
      seen.add(x);
    }
    expect(seen.size).toBe(3);
    expect(randInt(seedRng(1), 1)).toBe(0);
  });

  it('randInt rejects a bad range', () => {
    expect(() => randInt(seedRng(1), 0)).toThrow(RangeError);
    expect(() => randInt(seedRng(1), 2.5)).toThrow(RangeError);
  });

  it('nextFloat stays in [0, 1)', () => {
    const s = seedRng(3);
    for (let i = 0; i < 1000; i++) {
      const f = nextFloat(s);
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
    }
  });

  it('shuffle keeps every item exactly once', () => {
    const items = Array.from({ length: 104 }, (_, i) => i);
    const out = shuffle(seedRng(99), [...items]);
    expect([...out].sort((a, b) => a - b)).toEqual(items);
    expect(out).not.toEqual(items);
  });
});
