// Arena runs for the proof suites (spec 0005, AC-11, AC-12) and the measuring sweep.

import { emptyStats, playArena, type SeatStyleStats } from '../../arena';
import { botThinkMs, lateCallDelay, makeBotPolicy } from '../../policy';
import { BOT_ROSTER, drawLineup } from '../../roster';
import { SKILLS } from '../../tuning';
import { starterPolicy, starterThinkMs } from '../../starter';
import type { Twists } from '../../../engine';
import type { BotId, Difficulty } from '../../types';

/**
 * AC-11: seat 0 is the casual stand in (the starter bot, its own think time, its own 20%
 * BLITZ! miss, no late calls); seats 1 to 3 are `drawLineup(seed, 3)`. Returns seat 0's win
 * share; a tie for first counts as a loss.
 */
export function standInWinShare(difficulty: Difficulty, seeds: number): number {
  let wins = 0;
  for (let seed = 1; seed <= seeds; seed++) {
    const lineup = drawLineup(seed, 3);
    const { state } = playArena({
      seed,
      seats: 4,
      seatPolicies: [starterPolicy, ...lineup.map((id) => makeBotPolicy(id, difficulty))],
      think: (seat, v, rng) =>
        seat === 0
          ? starterThinkMs(rng)
          : botThinkMs(lineup[seat - 1] as BotId, difficulty, v, rng),
      lateCall: (seat, rng) => (seat === 0 ? null : lateCallDelay(difficulty, rng)),
    });
    const firsts = (state.result ?? []).filter((p) => p.place === 1);
    if (firsts.length === 1 && firsts[0]?.seat === 0) wins += 1;
  }
  return wins / seeds;
}

export interface Fingerprint {
  attackPromptness: number;
  lateWildShare: number;
  colorSwapRate: number;
  /** The raw sums, for a failing test's message. */
  totals: SeatStyleStats;
}

/** Spec 0007 AC-21: the Blitz arena pins its twists, so later twists never move its numbers. */
export const BLITZ_TWISTS = { chains: true, meter: true } as const;

/**
 * 4 seat all bot tables (spec 0005 AC-12 seating): seat i (1 to 3) takes
 * `BOT_ROSTER[(i + seed) % 3]` and seat 0 `BOT_ROSTER[seed % 3]`. Returns the style counters
 * summed per personality over seeds 1..`seeds`.
 */
export function tableSums(
  seeds: number,
  difficulty: Difficulty,
  twists?: Partial<Twists>,
): Map<BotId, SeatStyleStats> {
  const sums = new Map<BotId, SeatStyleStats>();
  for (const b of BOT_ROSTER) sums.set(b.id, emptyStats());
  for (let seed = 1; seed <= seeds; seed++) {
    const ids = [0, 1, 2, 3].map(
      (i) => (BOT_ROSTER[(i === 0 ? seed : i + seed) % 3] as { id: BotId }).id,
    );
    const { stats } = playArena({
      seed,
      seats: 4,
      seatPolicies: ids.map((id) => makeBotPolicy(id, difficulty)),
      think: (seat, v, rng) => botThinkMs(ids[seat] as BotId, difficulty, v, rng),
      lateCall: (_seat, rng) => lateCallDelay(difficulty, rng),
      seatSkills: ids.map(() => SKILLS[difficulty]),
      ...(twists && { twists }),
    });
    stats.forEach((st, seat) => {
      const sum = sums.get(ids[seat] as BotId) as SeatStyleStats;
      for (const key of Object.keys(sum) as (keyof SeatStyleStats)[]) sum[key] += st[key];
    });
  }
  return sums;
}

const ratio = (num: number, den: number) => (den === 0 ? Number.NaN : num / den);

/** AC-12: Classic 4 seat all bot tables at Normal. Counters are summed before dividing. */
export function fingerprints(seeds: number): Record<BotId, Fingerprint> {
  const out = {} as Record<BotId, Fingerprint>;
  for (const [id, t] of tableSums(seeds, 'normal')) {
    out[id] = {
      attackPromptness: ratio(t.attackPlays, t.attackChances),
      lateWildShare: ratio(t.lateWilds, t.wildPlays),
      colorSwapRate: ratio(t.colorSwaps, t.plays),
      totals: t,
    };
  }
  return out;
}

export interface ChainFingerprint {
  actionSetRate: number;
  numberChainShare: number;
  totals: SeatStyleStats;
}

/** Spec 0007 AC-21: Blitz 4 seat all bot tables, counters summed per personality. */
export function chainFingerprints(
  seeds: number,
  difficulty: Difficulty,
): Record<BotId, ChainFingerprint> {
  const out = {} as Record<BotId, ChainFingerprint>;
  for (const [id, t] of tableSums(seeds, difficulty, BLITZ_TWISTS)) {
    out[id] = {
      actionSetRate: ratio(t.actionSetPlays, t.actionSetCandidates),
      numberChainShare: ratio(t.numberChainPlays, t.chainPlays),
      totals: t,
    };
  }
  return out;
}

/** Mean cards per chain play, all personalities pooled. */
export function meanChainCards(f: Record<BotId, ChainFingerprint>): number {
  const all = Object.values(f).map((x) => x.totals);
  const plays = all.reduce((n, t) => n + t.chainPlays, 0);
  return ratio(
    all.reduce((n, t) => n + t.chainCards, 0),
    plays,
  );
}

/** A chain stat lead over both others: the smaller of the two ratios. */
export function chainLead(
  f: Record<BotId, ChainFingerprint>,
  id: BotId,
  stat: 'actionSetRate' | 'numberChainShare',
): number {
  const mine = f[id][stat];
  const others = (Object.keys(f) as BotId[]).filter((o) => o !== id).map((o) => f[o][stat]);
  return Math.min(...others.map((o) => mine / o));
}

/** Signature stat lead over both others: the smaller of the two ratios. */
export function lead(
  f: Record<BotId, Fingerprint>,
  id: BotId,
  stat: keyof Omit<Fingerprint, 'totals'>,
): number {
  const mine = f[id][stat];
  const others = (Object.keys(f) as BotId[]).filter((o) => o !== id).map((o) => f[o][stat]);
  return Math.min(...others.map((o) => mine / o));
}
