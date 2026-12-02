// `/match` route params (spec 0004, AC-1, API surface).

export interface MatchParams {
  seats: 2 | 3 | 4;
  seed?: number;
}

type Raw = string | string[] | undefined;

const MAX_U32 = 0xffff_ffff;

function first(value: Raw): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** `seats` must be exactly '2', '3' or '4', else 4. `seed` must be a u32 in digits, else dropped. */
export function parseMatchParams(params: { seats?: Raw; seed?: Raw }): MatchParams {
  const rawSeats = first(params.seats);
  const seats = rawSeats === '2' ? 2 : rawSeats === '3' ? 3 : 4;
  const rawSeed = first(params.seed);
  if (rawSeed !== undefined && /^\d+$/.test(rawSeed)) {
    const seed = Number(rawSeed);
    if (seed <= MAX_U32) return { seats, seed };
  }
  return { seats };
}
