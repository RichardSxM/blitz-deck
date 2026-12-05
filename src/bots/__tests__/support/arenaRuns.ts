// Arena runs for the proof suites (spec 0005, AC-11, AC-12) and the measuring sweep.

import { emptyStats, playArena, type SeatStyleStats } from '../../arena';
import { botThinkMs, lateCallDelay, makeBotPolicy, slamDelay } from '../../policy';
import { BOT_ROSTER, drawLineup } from '../../roster';
import { SKILLS } from '../../tuning';
import { starterPolicy, starterThinkMs } from '../../starter';
import { CHARACTER_IDS, powerOf, rotateCharacters } from '../../../engine';
import type { CharacterId, PlayerView, PowerId, RngState, Twists } from '../../../engine';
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

/**
 * Spec 0007 AC-21: the Blitz arena pins its twists, so later twists never move its numbers.
 * Spec 0009 AC-10 adds Slam-In; its tables pass `slamRoll` so the bots race. Spec 0010 AC-4
 * adds the Shot Clock: `playArena` throws on any timeout, so every table proves none happen.
 * Spec 0011 AC-5 adds the bomb.
 */
export const BLITZ_TWISTS = {
  chains: true,
  meter: true,
  slamIn: true,
  shotClock: true,
  bomb: true,
} as const;

/** Spec 0009 AC-8: each seat's slam roll, for an arena table seated with `ids`. */
export function slamRoll(ids: readonly BotId[], difficulty: Difficulty) {
  return (seat: number, v: PlayerView, rng: RngState): number | null =>
    slamDelay(ids[seat] as BotId, difficulty, v, rng);
}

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
      ...(twists && { twists, slam: slamRoll(ids, difficulty) }),
    });
    stats.forEach((st, seat) => {
      const sum = sums.get(ids[seat] as BotId) as SeatStyleStats;
      for (const key of Object.keys(sum) as (keyof SeatStyleStats)[]) sum[key] += st[key];
    });
  }
  return sums;
}

const ratio = (num: number, den: number) => (den === 0 ? Number.NaN : num / den);

export interface CharacterBalance {
  seeds: number;
  /** Matches won by going out, per character (AC-22). */
  wins: Record<CharacterId, number>;
  /** Matches that ended on a cap: no character wins them. */
  capped: number;
  /** `firePower` moves over all matches. */
  fires: number;
  /** Fires per personality and power. */
  firesBy: Record<BotId, Record<PowerId, number>>;
}

/**
 * Spec 0008 AC-22: 4 seat all bot Blitz tables (twists pinned to chains and meter), seated as
 * spec 0005 AC-12, with characters rotating by seat: seat i takes `CHARACTER_IDS[(i + seed) % 4]`.
 */
export function characterBalance(seeds: number, difficulty: Difficulty): CharacterBalance {
  const wins = Object.fromEntries(CHARACTER_IDS.map((c) => [c, 0])) as Record<CharacterId, number>;
  const zeroPowers = () =>
    Object.fromEntries(CHARACTER_IDS.map((c) => [powerOf(c), 0])) as Record<PowerId, number>;
  const firesBy = Object.fromEntries(BOT_ROSTER.map((b) => [b.id, zeroPowers()])) as Record<
    BotId,
    Record<PowerId, number>
  >;
  let capped = 0;
  let fires = 0;
  for (let seed = 1; seed <= seeds; seed++) {
    const ids = [0, 1, 2, 3].map(
      (i) => (BOT_ROSTER[(i === 0 ? seed : i + seed) % 3] as { id: BotId }).id,
    );
    const characters = rotateCharacters(seed, 4);
    const { events, stats } = playArena({
      seed,
      seats: 4,
      seatPolicies: ids.map((id) => makeBotPolicy(id, difficulty)),
      think: (seat, v, rng) => botThinkMs(ids[seat] as BotId, difficulty, v, rng),
      lateCall: (_seat, rng) => lateCallDelay(difficulty, rng),
      twists: BLITZ_TWISTS,
      slam: slamRoll(ids, difficulty),
      characters,
    });
    const over = events.find((e) => e.type === 'matchOver');
    const winner = over?.result.find((p) => p.place === 1)?.seat;
    if (over?.reason === 'out' && winner !== undefined) {
      wins[characters[winner] as CharacterId] += 1;
    } else capped += 1;
    stats.forEach((st, seat) => {
      fires += st.fires;
      firesBy[ids[seat] as BotId][powerOf(characters[seat] as CharacterId)] += st.fires;
    });
  }
  return { seeds, wins, capped, fires, firesBy };
}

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

export interface SlamReport {
  seeds: number;
  /** `slam` moves sent (claims), and the ones that won. */
  claims: number;
  wins: number;
  /** Slam wins per personality. */
  winsBy: Record<BotId, number>;
  /** Held moves dropped by a winning slam. */
  heldDropped: number;
}

/**
 * Spec 0009 AC-10, reported not asserted: 4 seat all bot Blitz tables seated as
 * `characterBalance`, counting claims, slam wins per personality and held moves dropped.
 */
export function slamReport(seeds: number, difficulty: Difficulty): SlamReport {
  const winsBy = Object.fromEntries(BOT_ROSTER.map((b) => [b.id, 0])) as Record<BotId, number>;
  let claims = 0;
  let wins = 0;
  let heldDropped = 0;
  for (let seed = 1; seed <= seeds; seed++) {
    const ids = [0, 1, 2, 3].map(
      (i) => (BOT_ROSTER[(i === 0 ? seed : i + seed) % 3] as { id: BotId }).id,
    );
    const { events, moves } = playArena({
      seed,
      seats: 4,
      seatPolicies: ids.map((id) => makeBotPolicy(id, difficulty)),
      think: (seat, v, rng) => botThinkMs(ids[seat] as BotId, difficulty, v, rng),
      lateCall: (_seat, rng) => lateCallDelay(difficulty, rng),
      twists: BLITZ_TWISTS,
      slam: slamRoll(ids, difficulty),
      characters: rotateCharacters(seed, 4),
    });
    claims += moves.filter((m) => m.type === 'slam').length;
    for (const e of events) {
      if (e.type === 'slamWon') {
        wins += 1;
        winsBy[ids[e.seat] as BotId] += 1;
      } else if (e.type === 'heldMoveRejected') heldDropped += 1;
    }
  }
  return { seeds, claims, wins, winsBy, heldDropped };
}

export interface BombReport {
  seeds: number;
  /** Bombs received (`bombLit` and `bombPassed` naming the seat as holder), per difficulty. */
  received: Record<'easy' | 'hard', number>;
  /** `bombExploded` on the seat, per difficulty. */
  blasts: Record<'easy' | 'hard', number>;
}

/** Blasts per bomb received. */
export const blastRate = (r: BombReport, d: 'easy' | 'hard'): number =>
  ratio(r.blasts[d], r.received[d]);

/**
 * Spec 0011 AC-5: 4 seat all bot Blitz tables, two Easy and two Hard seats, rotated by seed
 * (seat i is Easy when `(i + seed) % 4 < 2`), bots and characters seated as `characterBalance`.
 */
export function bombReport(seeds: number): BombReport {
  const received = { easy: 0, hard: 0 };
  const blasts = { easy: 0, hard: 0 };
  for (let seed = 1; seed <= seeds; seed++) {
    const ids = [0, 1, 2, 3].map(
      (i) => (BOT_ROSTER[(i === 0 ? seed : i + seed) % 3] as { id: BotId }).id,
    );
    const levels = [0, 1, 2, 3].map((i): 'easy' | 'hard' => ((i + seed) % 4 < 2 ? 'easy' : 'hard'));
    const level = (seat: number) => levels[seat] as 'easy' | 'hard';
    const { events } = playArena({
      seed,
      seats: 4,
      seatPolicies: ids.map((id, seat) => makeBotPolicy(id, level(seat))),
      think: (seat, v, rng) => botThinkMs(ids[seat] as BotId, level(seat), v, rng),
      lateCall: (seat, rng) => lateCallDelay(level(seat), rng),
      twists: BLITZ_TWISTS,
      slam: (seat, v, rng) => slamDelay(ids[seat] as BotId, level(seat), v, rng),
      characters: rotateCharacters(seed, 4),
    });
    for (const e of events) {
      if (e.type === 'bombLit') received[level(e.holder)] += 1;
      else if (e.type === 'bombPassed') received[level(e.to)] += 1;
      else if (e.type === 'bombExploded') blasts[level(e.holder)] += 1;
    }
  }
  return { seeds, received, blasts };
}
