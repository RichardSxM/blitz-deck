// Arena proof suites (spec 0005, build task 4): legality and determinism (AC-4), the stale
// turn move, win rates against the casual stand in (AC-11) and style fingerprints (AC-12).
// About 16000 simulated matches: slow on purpose, each test carries its own timeout.

import { playArena } from '../arena';
import { botThinkMs, lateCallDelay, makeBotPolicy, policyWithSkill } from '../policy';
import { BOT_IDS, drawLineup } from '../roster';
import { SKILLS } from '../tuning';
import type { BotId, Difficulty } from '../types';
import { rotateCharacters } from '../../engine';
import {
  BLITZ_TWISTS,
  blastRate,
  bombReport,
  characterBalance,
  chainFingerprints,
  chainLead,
  fingerprints,
  lead,
  meanChainCards,
  slamRoll,
  standInWinShare,
} from './support/arenaRuns';

const DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard'];
const SLOW = 900_000;

/**
 * An all bot table: seat 0 is `BOT_IDS[seed % 3]`, seats 1 on are `drawLineup`. Classic unless
 * `blitz` (spec 0007 AC-21 pins the twists to chains and meter; spec 0009 AC-10 adds Slam-In;
 * spec 0010 AC-4 adds the Shot Clock).
 */
function allBots(seed: number, seats: 2 | 3 | 4, difficulty: Difficulty, blitz = false) {
  const ids: BotId[] = [BOT_IDS[seed % 3] as BotId, ...drawLineup(seed, (seats - 1) as 1 | 2 | 3)];
  return playArena({
    seed,
    seats,
    seatPolicies: ids.map((id) => makeBotPolicy(id, difficulty)),
    think: (seat, v, rng) => botThinkMs(ids[seat] as BotId, difficulty, v, rng),
    lateCall: (_seat, rng) => lateCallDelay(difficulty, rng),
    ...(blitz && { twists: BLITZ_TWISTS, slam: slamRoll(ids, difficulty) }),
  });
}

describe('legal and exact (AC-4)', () => {
  it(
    'over 1000 seeds × 3 difficulties × 2, 3 and 4 seats, no bot move is rejected',
    () => {
      let matches = 0;
      for (const difficulty of DIFFICULTIES) {
        for (const seats of [2, 3, 4] as const) {
          for (let seed = 1; seed <= 1000; seed++) {
            // playArena throws on any rejected turn move, settle or tick.
            expect(allBots(seed, seats, difficulty).state.phase).toBe('over');
            matches += 1;
          }
        }
      }
      expect(matches).toBe(9000);
    },
    SLOW,
  );

  it(
    'running twice gives identical moves',
    () => {
      for (const difficulty of DIFFICULTIES) {
        for (const seats of [2, 3, 4] as const) {
          for (let seed = 1; seed <= 40; seed++) {
            expect(allBots(seed, seats, difficulty).moves).toEqual(
              allBots(seed, seats, difficulty).moves,
            );
          }
        }
      }
    },
    SLOW,
  );

  it(
    'a stale turn move (its window expired while the bot thought) still lands legally',
    () => {
      // Bots that never arm and never call late: every 1 card hand leaves a window open.
      const skill = {
        slip: 0,
        blitzMiss: 1,
        lateCall: 0,
        awareness: 'next' as const,
        chainCap: 3 as const,
        powerAim: 'best' as const,
        slamNotice: 0,
        slamReactMs: [0, 0] as const,
      };
      let stale = 0;
      for (let seed = 1; seed <= 400 && stale === 0; seed++) {
        const ids: BotId[] = ['pixel', 'pixel'];
        const { moves, events } = playArena({
          seed,
          seats: 2,
          seatPolicies: ids.map((id) => policyWithSkill(id, skill)),
          think: (seat, v, rng) => botThinkMs(ids[seat] as BotId, 'normal', v, rng),
          lateCall: () => null,
        });
        moves.forEach((m, i) => {
          if (m.type !== 'tick') return;
          const missed = events.find((e) => e.type === 'blitzMissed' && e.at === m.at);
          if (!missed || missed.type !== 'blitzMissed') return;
          const before = moves.slice(0, i).findLast((x) => x.type !== 'tick');
          const after = moves.slice(i + 1).find((x) => x.type !== 'tick');
          // Decided at the settle before the tick, landed after it, by the seat that missed.
          if (before?.type === 'settle' && after && 'seat' in after && after.seat === missed.seat) {
            stale += 1;
          }
        });
      }
      expect(stale).toBeGreaterThan(0);
    },
    SLOW,
  );
});

describe('win rates against the casual stand in (AC-11)', () => {
  // 4 seats, 2000 seeds per difficulty; a tie for first is a loss for seat 0. One standard
  // error at n = 2000 is about 1 point, and no extra tolerance is added.
  it(
    'Easy: the stand in wins at least 30%',
    () => {
      expect(standInWinShare('easy', 2000)).toBeGreaterThanOrEqual(0.3);
    },
    SLOW,
  );

  it(
    'Normal: the stand in wins 18 to 30%',
    () => {
      const share = standInWinShare('normal', 2000);
      expect(share).toBeGreaterThanOrEqual(0.18);
      expect(share).toBeLessThanOrEqual(0.3);
    },
    SLOW,
  );

  // Hard is judged relative to Normal on the same seeds: the game's luck caps how far any
  // memoryless bot can push the stand in (spec 0005 rationale, "Hard goal").
  it(
    'Hard: the stand in wins at most 26%, and at least 2 points less than against Normal',
    () => {
      const hard = standInWinShare('hard', 2000);
      const normal = standInWinShare('normal', 2000);
      expect(hard).toBeLessThanOrEqual(0.26);
      expect(hard).toBeLessThanOrEqual(normal - 0.02);
    },
    SLOW,
  );
});

describe('style fingerprints (AC-12)', () => {
  it(
    'each personality leads its signature stat over both others',
    () => {
      const f = fingerprints(1000);
      for (const id of BOT_IDS) {
        const t = f[id].totals;
        // A zero denominator fails the test.
        expect(t.attackChances).toBeGreaterThan(0);
        expect(t.wildPlays).toBeGreaterThan(0);
        expect(t.plays).toBeGreaterThan(0);
      }
      expect(lead(f, 'volt', 'attackPromptness')).toBeGreaterThanOrEqual(1.5);
      expect(lead(f, 'nova', 'lateWildShare')).toBeGreaterThanOrEqual(1.5);
      expect(lead(f, 'pixel', 'colorSwapRate')).toBeGreaterThanOrEqual(1.3);
    },
    SLOW,
  );
});

describe('Blitz arena (spec 0007 AC-21)', () => {
  it(
    'over 1000 seeds × 3 difficulties × 2, 3 and 4 seats, no bot move is rejected and chains keep the cap',
    () => {
      let matches = 0;
      let chains = 0;
      let slams = 0;
      for (const difficulty of DIFFICULTIES) {
        const cap = SKILLS[difficulty].chainCap ?? Infinity;
        let longest = 0;
        for (const seats of [2, 3, 4] as const) {
          for (let seed = 1; seed <= 1000; seed++) {
            // playArena throws on any rejected turn move, settle or tick.
            const { state, moves } = allBots(seed, seats, difficulty, true);
            expect(state.phase).toBe('over');
            for (const m of moves) {
              if (m.type === 'slam') slams += 1;
              if (m.type !== 'play' || m.cards.length < 2) continue;
              chains += 1;
              longest = Math.max(longest, m.cards.length);
            }
            matches += 1;
          }
        }
        expect(longest).toBeLessThanOrEqual(cap);
      }
      expect(matches).toBe(9000);
      expect(chains).toBeGreaterThan(0);
      // Spec 0009 AC-10: the bots race for slams on these tables.
      expect(slams).toBeGreaterThan(0);
    },
    SLOW,
  );

  it(
    'at Normal, Volt leads actionSetRate by 1.5× and Nova leads numberChainShare by 1.2×',
    () => {
      const f = chainFingerprints(1000, 'normal');
      for (const id of BOT_IDS) {
        // A zero denominator fails the test.
        expect(f[id].totals.actionSetCandidates).toBeGreaterThan(0);
        expect(f[id].totals.chainPlays).toBeGreaterThan(0);
      }
      expect(chainLead(f, 'volt', 'actionSetRate')).toBeGreaterThanOrEqual(1.5);
      expect(chainLead(f, 'nova', 'numberChainShare')).toBeGreaterThanOrEqual(1.2);
    },
    SLOW,
  );

  it(
    'on the same seeds, Hard chains are on average at least as long as Easy chains',
    () => {
      const easy = meanChainCards(chainFingerprints(1000, 'easy'));
      const hard = meanChainCards(chainFingerprints(1000, 'hard'));
      expect(easy).toBeGreaterThan(0);
      expect(hard).toBeGreaterThanOrEqual(easy);
    },
    SLOW,
  );
});

describe('Blitz Powers (spec 0008 AC-19, AC-22)', () => {
  it(
    'with characters, over 200 seeds × 3 difficulties × 2, 3 and 4 seats, no bot move is rejected',
    () => {
      let fires = 0;
      for (const difficulty of DIFFICULTIES) {
        for (const seats of [2, 3, 4] as const) {
          for (let seed = 1; seed <= 200; seed++) {
            const ids: BotId[] = [
              BOT_IDS[seed % 3] as BotId,
              ...drawLineup(seed, (seats - 1) as 1 | 2 | 3),
            ];
            // playArena throws on any rejected turn move, settle or tick.
            const { state, moves } = playArena({
              seed,
              seats,
              seatPolicies: ids.map((id) => makeBotPolicy(id, difficulty)),
              think: (seat, v, rng) => botThinkMs(ids[seat] as BotId, difficulty, v, rng),
              lateCall: (_seat, rng) => lateCallDelay(difficulty, rng),
              twists: BLITZ_TWISTS,
              slam: slamRoll(ids, difficulty),
              characters: rotateCharacters(seed, seats),
            });
            expect(state.phase).toBe('over');
            fires += moves.filter((m) => m.type === 'firePower').length;
          }
        }
      }
      expect(fires).toBeGreaterThan(0);
    },
    SLOW,
  );

  it(
    'at Normal over 1000 seeds, every character wins between 20% and 30%',
    () => {
      const b = characterBalance(1000, 'normal');
      // Reported, not asserted: capped matches, fires per match, fires per personality.
      console.log(
        `balance: ${JSON.stringify(b.wins)}, capped ${b.capped}, ` +
          `fires per match ${(b.fires / b.seeds).toFixed(2)}, by bot ${JSON.stringify(b.firesBy)}`,
      );
      for (const wins of Object.values(b.wins)) {
        expect(wins / b.seeds).toBeGreaterThanOrEqual(0.2);
        expect(wins / b.seeds).toBeLessThanOrEqual(0.3);
      }
    },
    SLOW,
  );
});

describe('Hot Potato Bomb (spec 0011 AC-5)', () => {
  it(
    'over 1000 4 seat Blitz seeds, Hard suffers at least 20% fewer blasts per bomb received than Easy',
    () => {
      const r = bombReport(1000);
      const easy = blastRate(r, 'easy');
      const hard = blastRate(r, 'hard');
      // Reported, not asserted: the raw counts behind each rate.
      console.log(
        `bomb: easy ${easy.toFixed(3)} (${r.blasts.easy}/${r.received.easy}), ` +
          `hard ${hard.toFixed(3)} (${r.blasts.hard}/${r.received.hard}), ` +
          `hard/easy ${(hard / easy).toFixed(2)}`,
      );
      expect(r.received.easy).toBeGreaterThan(0);
      expect(r.received.hard).toBeGreaterThan(0);
      expect(hard).toBeLessThanOrEqual(easy * 0.8);
    },
    SLOW,
  );
});
