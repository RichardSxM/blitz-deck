// Parity (spec 0005, AC-4, AC-11, AC-12): the arena runs the runner's algorithm. One scripted
// match goes through the runner on a fake clock and through `playArena`, and the moves match.
//
// The harness human acts every 100 ms of wall time: on its turn it plays the first playable
// card (arming BLITZ! at 2 cards, a Wild names color 'a' one step later), else draws. In the
// arena, seat 0 plays the same choice, timed to the next 100 ms step after its settle.

import { playArena } from '@/bots/arena';
import * as Policy from '@/bots/policy';
import { botThinkMs, lateCallDelay, makeBotPolicy, slamDelay } from '@/bots/policy';
import { SKILLS } from '@/bots/tuning';
import type { BotId, Difficulty } from '@/bots/types';
import { builtTwists, cardOf, legalPlays, slamTwin } from '@/engine';
import type { EngineEvent, MoveIntent, PlayerView, Move, Policy as EnginePolicy } from '@/engine';

import { batchDurations, SLAM_FLOOR_MS, sumDurations } from '../budget';
import { resolveCharacters } from '../characters';
import { filterEvents } from '../events';
import { makeHarness, playUntil } from './support/harness';

const STEP_MS = 100;

function humanChoice(v: PlayerView): { intent: MoveIntent; wild: boolean } {
  const legal = legalPlays(v);
  const card = legal.playable[0];
  if (card === undefined) {
    return { intent: { type: legal.canDraw ? 'draw' : 'keep', seat: v.seat }, wild: false };
  }
  const face = cardOf(card).face;
  const wild = face === 'wild' || face === 'wild4';
  const intent: MoveIntent = { type: 'play', seat: v.seat, cards: [card] };
  if (wild) intent.color = 'a';
  if (v.hand.length === 2) intent.blitz = true;
  return { intent, wild };
}

const scriptedHuman: EnginePolicy = (v) => humanChoice(v).intent;

/** The next 100 ms step at or after the settle, plus one step for the color picker. */
function humanThink(v: PlayerView): number {
  const step = Math.ceil(v.now / STEP_MS) * STEP_MS;
  return step - v.now + (humanChoice(v).wild ? STEP_MS : 0);
}

/**
 * The harness human slams only by tapping its first playable card on its own turn when that card
 * is the twin: the runner routes the tap to a slam, clamped to the reaction floor.
 */
function humanSlam(v: PlayerView): number | null {
  if (v.current !== 0) return null;
  const { intent } = humanChoice(v);
  if (intent.type !== 'play' || intent.cards[0] !== slamTwin(v)) return null;
  return Math.max(SLAM_FLOOR_MS, humanThink(v));
}

const runnerBudget = (events: readonly EngineEvent[]) =>
  sumDurations(batchDurations(filterEvents(events, 0)));

function runnerMoves(
  seed: number,
  seats: 2 | 3 | 4,
  difficulty: Difficulty,
  lineup: BotId[],
  blitz = false,
) {
  const h = makeHarness({
    seed,
    seats,
    difficulty,
    lineup,
    ...(blitz && { mode: 'blitz' as const, character: 'random' as const }),
  });
  h.runner.start();
  playUntil(h, () => h.store.getState().status === 'over', { stepMs: STEP_MS, arm: true });
  expect(h.reports).toHaveLength(0);
  return h.runner.replay()!.moves;
}

function arenaMoves(
  seed: number,
  seats: 2 | 3 | 4,
  difficulty: Difficulty,
  lineup: BotId[],
  blitz = false,
) {
  return arenaRun(seed, seats, difficulty, lineup, blitz).moves;
}

function arenaRun(
  seed: number,
  seats: 2 | 3 | 4,
  difficulty: Difficulty,
  lineup: BotId[],
  blitz = false,
) {
  return playArena({
    ...(blitz && {
      twists: builtTwists(),
      characters: resolveCharacters(seed, 'blitz', 'random', lineup),
    }),
    seed,
    seats,
    seatPolicies: [scriptedHuman, ...lineup.map((id) => makeBotPolicy(id, difficulty))],
    think: (seat, v, rng) =>
      seat === 0 ? humanThink(v) : botThinkMs(lineup[seat - 1]!, difficulty, v, rng),
    lateCall: (seat, rng) => (seat === 0 ? null : lateCallDelay(difficulty, rng)),
    slam: (seat, v, rng) =>
      seat === 0 ? humanSlam(v) : slamDelay(lineup[seat - 1]!, difficulty, v, rng),
    budgetMs: runnerBudget,
  });
}

describe('runner and arena parity', () => {
  const cases: [number, 2 | 3 | 4, Difficulty, BotId[]][] = [
    [42, 4, 'normal', ['volt', 'nova', 'pixel']],
    [7, 4, 'easy', ['pixel', 'volt', 'nova']],
    [19, 3, 'hard', ['nova', 'pixel']],
    [23, 2, 'easy', ['pixel']],
  ];

  it.each(cases)('seed %i, %i seats, %s: identical moves', (seed, seats, difficulty, lineup) => {
    const viaRunner = runnerMoves(seed, seats, difficulty, lineup);
    const viaArena = arenaMoves(seed, seats, difficulty, lineup);
    expect(viaRunner.length).toBeGreaterThan(20);
    expect(viaArena).toEqual(viaRunner);
  });

  it('also matches on a match with late BLITZ! calls by bots', () => {
    const lineup: BotId[] = ['volt', 'nova', 'pixel'];
    const seed = Array.from({ length: 300 }, (_, k) => k + 1).find((k) =>
      arenaMoves(k, 4, 'easy', lineup).some((m) => m.type === 'callBlitz' && m.seat !== 0),
    );
    expect(seed).toBeDefined();
    expect(arenaMoves(seed!, 4, 'easy', lineup)).toEqual(runnerMoves(seed!, 4, 'easy', lineup));
  });

  describe('in Blitz with the bomb (spec 0011 AC-5)', () => {
    // Every bot turn decision goes through `planTurn`, so a spy sees its view and its think time.
    // A move planned at `view.now + thinkMs` matches the applied move's `at` only when the
    // driver decided at `at === view.now`.
    const lineup: BotId[] = ['volt', 'nova', 'pixel'];
    let planned: { key: string; hurried: boolean }[] = [];
    const keyOf = (m: object) => JSON.stringify(m, Object.keys(m).sort());

    beforeEach(() => {
      planned = [];
      const real = Policy.planTurn;
      jest.spyOn(Policy, 'planTurn').mockImplementation((policy, think, v, rng) => {
        const plan = real(policy, think, v, rng);
        if (plan) {
          planned.push({
            key: keyOf({ ...plan.intent, at: v.now + plan.thinkMs }),
            hurried: Policy.hurries(v, SKILLS.hard),
          });
        }
        return plan;
      });
    });
    afterEach(() => jest.restoreAllMocks());

    /** Each applied bot turn move, checked against the decision that planned it. */
    function checkDecidedAtNow(moves: readonly Move[]): { hurriedApplied: number } {
      const pool = new Map<string, { hurried: boolean }[]>();
      for (const p of planned) pool.set(p.key, [...(pool.get(p.key) ?? []), p]);
      let hurriedApplied = 0;
      for (const m of moves) {
        if (m.type === 'settle' || m.type === 'tick') continue;
        if (m.seat === 0 || m.type === 'slam' || m.type === 'callBlitz') continue;
        const match = pool.get(keyOf(m))?.shift();
        expect(match).toBeDefined();
        if (match?.hurried) hurriedApplied += 1;
      }
      return { hurriedApplied };
    }

    it('lit, passed, blown and a hurried holder: decided at view.now, identical moves', () => {
      // A bot holding the bomb draws its think time first (planTurn), in both drivers alike.
      expect(builtTwists().bomb).toBe(true);
      const seed = Array.from({ length: 300 }, (_, k) => k + 1).find((k) => {
        planned = [];
        const run = arenaRun(k, 4, 'hard', lineup, true);
        const types = new Set(run.events.map((e) => e.type));
        return (
          types.has('bombLit') &&
          types.has('bombPassed') &&
          types.has('bombExploded') &&
          checkDecidedAtNow(run.moves).hurriedApplied > 0
        );
      });
      expect(seed).toBeDefined();

      planned = [];
      const viaArena = arenaMoves(seed!, 4, 'hard', lineup, true);
      expect(checkDecidedAtNow(viaArena).hurriedApplied).toBeGreaterThan(0);

      planned = [];
      const viaRunner = runnerMoves(seed!, 4, 'hard', lineup, true);
      expect(checkDecidedAtNow(viaRunner).hurriedApplied).toBeGreaterThan(0);

      expect(viaArena).toEqual(viaRunner);
    });
  });

  it('also matches in Blitz with characters, on a match where a bot fires its power', () => {
    // Spec 0008 AC-19: a bot fire settles on the `powerFired` budget in both drivers. Spec 0010
    // AC-4: Blitz runs the Shot Clock, so both drivers race the same turn deadlines.
    expect(builtTwists().shotClock).toBe(true);
    const lineup: BotId[] = ['volt', 'nova', 'pixel'];
    const seed = Array.from({ length: 300 }, (_, k) => k + 1).find((k) =>
      arenaMoves(k, 4, 'normal', lineup, true).some((m) => m.type === 'firePower' && m.seat !== 0),
    );
    expect(seed).toBeDefined();
    expect(arenaMoves(seed!, 4, 'normal', lineup, true)).toEqual(
      runnerMoves(seed!, 4, 'normal', lineup, true),
    );
  });

  it.each([
    ['hard', 4],
    ['easy', 2],
  ] as const)(
    'also matches in Blitz on a %s match where a bot slams (%i seats)',
    (level, seats) => {
      // Spec 0009 AC-10: the slam roll, the `slam` queue kind and the stale drops, in both drivers.
      const lineup: BotId[] = (['volt', 'nova', 'pixel'] as BotId[]).slice(0, seats - 1);
      const seed = Array.from({ length: 300 }, (_, k) => k + 1).find((k) =>
        arenaMoves(k, seats, level, lineup, true).some((m) => m.type === 'slam' && m.seat !== 0),
      );
      expect(seed).toBeDefined();
      expect(arenaMoves(seed!, seats, level, lineup, true)).toEqual(
        runnerMoves(seed!, seats, level, lineup, true),
      );
    },
  );
});
