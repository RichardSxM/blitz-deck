// Curve proof (spec 0015 AC-17): a headless first hours of play. Nova's bot brain stands in for
// you at seat 0 and picks Random from the owned pool (so the pool grows as it unlocks). The
// first 4 matches are Easy with 2 rivals, then Normal with 3, all Blitz, rivals at the setup
// difficulty. The tutorial's 40 XP comes first. Time is each match's active time (`state.now`,
// the runner's `matchTimeMs`, settle budgets included) plus 5 s between matches for the result
// panel and Rematch. Several players (seed streams) run, and each must land in the windows.
// Sits beside the bot arena: skip it while iterating (`--testPathIgnorePatterns arena`).

import { playArena } from '@/bots/arena';
import { botThinkMs, lateCallDelay, makeBotPolicy, slamDelay } from '@/bots/policy';
import { drawLineup } from '@/bots/roster';
import type { BotId, Difficulty } from '@/bots/types';
import type { EngineEvent } from '@/engine';
import {
  applyMatchAward,
  applyTutorialAward,
  defaultProfile,
  type ProfileRecord,
} from '@/stores/profileStore';

import { batchDurations, sumDurations } from '../budget';
import { resolveCharacters } from '../characters';
import { filterEvents } from '../events';
import { levelOf, matchXpInputFrom, ownedCharacters } from '../progression';
import { rulesFor } from '../runner';

const BETWEEN_MS = 5_000;
const MINUTE = 60_000;
const PLAYERS = 12;
const STAND_IN: BotId = 'nova';

const runnerBudget = (events: readonly EngineEvent[]) =>
  sumDurations(batchDurations(filterEvents(events, 0)));

interface Sample {
  /** Minutes played when this match's award landed. */
  minutes: number;
  xp: number;
  level: number;
}

/** One player's first `untilMinutes` of play: their level after each match. */
function playSession(player: number, untilMinutes: number): Sample[] {
  const tutorial = applyTutorialAward(defaultProfile());
  let record: ProfileRecord = tutorial ? tutorial.record : defaultProfile();
  let elapsed = 0;
  const samples: Sample[] = [];
  for (let match = 0; elapsed < untilMinutes * MINUTE; match++) {
    const seed = player * 10_000 + match + 1;
    const difficulty: Difficulty = match < 4 ? 'easy' : 'normal';
    const seats = match < 4 ? 3 : 4;
    const lineup = drawLineup(seed, (seats - 1) as 2 | 3);
    const ids: BotId[] = [STAND_IN, ...lineup];
    const characters = resolveCharacters(
      seed,
      'blitz',
      'random',
      lineup,
      ownedCharacters(record.owned),
    );
    const { state, events } = playArena({
      seed,
      seats,
      seatPolicies: ids.map((id) => makeBotPolicy(id, difficulty)),
      think: (seat, v, rng) => botThinkMs(ids[seat] as BotId, difficulty, v, rng),
      lateCall: (_seat, rng) => lateCallDelay(difficulty, rng),
      slam: (seat, v, rng) => slamDelay(ids[seat] as BotId, difficulty, v, rng),
      budgetMs: runnerBudget,
      twists: rulesFor({ seats, mode: 'blitz' }).twists,
      characters,
    });
    const over = events.find(
      (e): e is Extract<EngineEvent, { type: 'matchOver' }> => e.type === 'matchOver',
    );
    if (!over) throw new Error(`seed ${seed}: no matchOver`);
    record = applyMatchAward(record, {
      ...matchXpInputFrom(over, 0, 'blitz', difficulty),
      longestChain: over.stats[0]?.longestChain ?? 0,
      character: characters[0] ?? null,
    }).record;
    elapsed += state.now + BETWEEN_MS;
    samples.push({ minutes: elapsed / MINUTE, xp: record.xp, level: levelOf(record.xp) });
  }
  return samples;
}

/** The level reached by `minutes` (the last award at or before it). */
function levelAt(samples: readonly Sample[], minutes: number): number {
  let level = 2; // the tutorial's reward
  for (const s of samples) if (s.minutes <= minutes) level = s.level;
  return level;
}

/** Total XP by `minutes`. */
function xpAt(samples: readonly Sample[], minutes: number): number {
  let xp = 40;
  for (const s of samples) if (s.minutes <= minutes) xp = s.xp;
  return xp;
}

/** Minutes until `level` is first reached, or Infinity. */
function minutesTo(samples: readonly Sample[], level: number): number {
  return samples.find((s) => s.level >= level)?.minutes ?? Number.POSITIVE_INFINITY;
}

describe('progression curve (AC-17)', () => {
  const sessions = Array.from({ length: PLAYERS }, (_, p) => playSession(p + 1, 80));

  it('prints the curve for the spec', () => {
    const rows = sessions.map((s, p) => ({
      player: p + 1,
      xp25: xpAt(s, 25),
      xp60: xpAt(s, 60),
      xp80: xpAt(s, 80),
      at25: levelAt(s, 25),
      at60: levelAt(s, 60),
      to5: Math.round(minutesTo(s, 5)),
      to9: Math.round(minutesTo(s, 9)),
      matches: s.filter((x) => x.minutes <= 60).length,
    }));
    // A record for retuning: `npx jest arenaCurve` shows it.
    console.log(JSON.stringify(rows));
    expect(rows).toHaveLength(PLAYERS);
  });

  it.each(sessions.map((s, p) => [p + 1, s] as const))(
    'player %i: level 5 within 25 min, 7 to 9 at 60 min, 9 within 80 min',
    (_player, samples) => {
      expect(levelAt(samples, 25)).toBeGreaterThanOrEqual(5);
      const at60 = levelAt(samples, 60);
      expect(at60).toBeGreaterThanOrEqual(7);
      expect(at60).toBeLessThanOrEqual(9);
      expect(minutesTo(samples, 9)).toBeLessThanOrEqual(80);
    },
  );
});
