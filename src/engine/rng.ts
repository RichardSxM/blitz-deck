// Seeded randomness (spec 0002, Decision and RNG use).
// sfc32 seeded by splitmix32, rejection sampled `randInt`, Fisher Yates shuffle.
// The state is a plain [u32, u32, u32, u32] tuple that these functions advance in place.
// Golden vector tests pin the outputs: changing anything here breaks every saved replay.

import type { RngState } from './types';

const TWO_32 = 0x1_0000_0000;

/** splitmix32: a u32 stream, used only to expand a seed into sfc32's four words. */
function splitmix32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x9e3779b9) >>> 0;
    let t = a ^ (a >>> 16);
    t = Math.imul(t, 0x21f0aaad);
    t ^= t >>> 15;
    t = Math.imul(t, 0x735a2d97);
    t ^= t >>> 15;
    return t >>> 0;
  };
}

/** Expands a u32 seed into a fresh sfc32 state. */
export function seedRng(seed: number): RngState {
  const next = splitmix32(seed);
  return [next(), next(), next(), next()];
}

/** Advances the state and returns the next u32 (sfc32: `t = a + b + counter++`). */
export function nextU32(s: RngState): number {
  const [a, b, c, d] = s;
  const t = (((a + b) | 0) + d) | 0;
  const rotated = (c << 21) | (c >>> 11);
  s[0] = (b ^ (b >>> 9)) >>> 0;
  s[1] = (c + (c << 3)) >>> 0;
  s[2] = (rotated + t) >>> 0;
  s[3] = (d + 1) >>> 0;
  return t >>> 0;
}

/** A uniform integer in `[0, n)`, by rejection sampling (no modulo bias). */
export function randInt(s: RngState, n: number): number {
  if (!Number.isInteger(n) || n < 1 || n > TWO_32) {
    throw new RangeError(`randInt: n must be an integer in [1, 2^32], got ${n}`);
  }
  const limit = TWO_32 - (TWO_32 % n);
  for (;;) {
    const x = nextU32(s);
    if (x < limit) return x % n;
  }
}

/** A float in `[0, 1)`. For policies only: the engine itself uses `randInt`. */
export function nextFloat(s: RngState): number {
  return nextU32(s) / TWO_32;
}

/** Fisher Yates, from the last index down to 1, in place. */
export function shuffle<T>(s: RngState, items: T[]): T[] {
  for (let i = items.length - 1; i >= 1; i--) {
    const j = randInt(s, i + 1);
    const tmp = items[i] as T;
    items[i] = items[j] as T;
    items[j] = tmp;
  }
  return items;
}

/** A u32 seed for one seat's own stream (bots, #6), independent of the match RNG. */
export function deriveSeed(seed: number, seat: number): number {
  return splitmix32((seed ^ Math.imul(seat + 1, 0x85ebca6b)) >>> 0)();
}
