// Spec 0017 AC-8, AC-14: the runner's match events. `match_started` once the deal publishes;
// `match_ended` at most once per match, from matchOver, a live restart or a live dispose, with the
// active time (pauses left out) and your stats in snake_case; a Rematch after `over`, a quit
// before the deal and a drill send nothing.

import type { AnalyticsEvent, MatchEndedProps } from '@/services/analyticsEvents';

import type { DrillSetup } from '../runner';
import { makeHarness, playUntil, type Harness } from './support/harness';

type Sent = AnalyticsEvent[];

function harness(setup: Parameters<typeof makeHarness>[0] = {}): { h: Harness; sent: Sent } {
  const sent: Sent = [];
  const h = makeHarness(
    { seed: 42, mode: 'blitz', seats: 3, difficulty: 'hard', ...setup },
    {
      track: (e) => sent.push(e),
    },
  );
  return { h, sent };
}

const names = (sent: Sent) => sent.map((e) => e.name);
const ended = (sent: Sent): MatchEndedProps[] =>
  sent.flatMap((e) => (e.name === 'match_ended' ? [e.props] : []));
const isOver = (h: Harness) => () => h.store.getState().status === 'over';

const STAT_KEYS = [
  'cards_played',
  'chains',
  'longest_chain',
  'slams',
  'stacks_passed',
  'bomb_blasts',
  'blitz_misses',
  'timeouts',
  'powers_fired',
];

describe('match_started', () => {
  it('goes out once the deal publishes, with the setup and your resolved character', () => {
    const { h, sent } = harness({ character: 'ember' });
    expect(sent).toEqual([]);
    h.runner.start();
    expect(names(sent)).toEqual(['match_started']);
    const replay = h.runner.replay()!;
    expect(sent[0]).toEqual({
      name: 'match_started',
      props: {
        mode: 'blitz',
        seats: 3,
        difficulty: 'hard',
        character: replay.setup.characters![0],
        seed: 42,
      },
    });
  });

  it('carries no character in Classic', () => {
    const { h, sent } = harness({ mode: 'classic', character: 'random' });
    h.runner.start();
    expect(sent[0]).toMatchObject({ props: { character: null, mode: 'classic' } });
  });
});

describe('match_ended at matchOver', () => {
  it('goes out once with the result, the engine time and your stats', () => {
    const { h, sent } = harness();
    h.runner.start();
    playUntil(h, isOver(h));
    const [end] = ended(sent);
    expect(ended(sent)).toHaveLength(1);
    const result = h.store.getState().result!;
    const you = result.rows.find((r) => r.seat === 0)!;
    expect(end).toMatchObject({
      mode: 'blitz',
      seats: 3,
      difficulty: 'hard',
      seed: 42,
      result: you.place === 1 ? 'win' : 'loss',
      placing: you.place,
      reason: result.reason,
      duration_ms: result.matchTimeMs,
      cards_played: result.you.cardsPlayed,
      stacks_passed: result.you.stacksPassed,
    });
    expect(Object.keys(end!)).toEqual(expect.arrayContaining(STAT_KEYS));
  });

  it('a Rematch after over sends no quit, and the new match starts fresh', () => {
    const { h, sent } = harness();
    h.runner.start();
    playUntil(h, isOver(h));
    h.runner.restart();
    expect(ended(sent)).toHaveLength(1);
    expect(names(sent).filter((n) => n === 'match_started')).toHaveLength(2);
  });
});

describe('quits', () => {
  it('dispose mid match sends one quit with the live stats and active time without pauses', () => {
    const { h, sent } = harness();
    h.runner.start();
    h.sched.advance(4000);
    h.runner.pause('button');
    h.sched.advance(60_000); // paused: not counted
    h.runner.resume();
    h.sched.advance(1000);
    h.runner.dispose();
    h.runner.dispose();
    const quits = ended(sent);
    expect(quits).toHaveLength(1);
    expect(quits[0]).toMatchObject({ result: 'quit', placing: null, reason: 'quit' });
    expect(quits[0]!.duration_ms).toBe(5000);
    expect(Object.keys(quits[0]!)).toEqual(expect.arrayContaining(STAT_KEYS));
  });

  it('a live restart sends reason restart, then a new match_started', () => {
    const { h, sent } = harness();
    h.runner.start();
    h.sched.advance(2000);
    h.runner.restart();
    expect(names(sent)).toEqual(['match_started', 'match_ended', 'match_started']);
    expect(ended(sent)[0]).toMatchObject({ result: 'quit', reason: 'restart' });
  });

  it('quitting while paused still counts as a quit', () => {
    const { h, sent } = harness();
    h.runner.start();
    h.sched.advance(1500);
    h.runner.pause('back');
    h.runner.dispose();
    expect(ended(sent)[0]).toMatchObject({ result: 'quit', duration_ms: 1500 });
  });

  it('a dispose before the deal publishes sends neither event', () => {
    const { h, sent } = harness();
    h.runner.dispose();
    expect(sent).toEqual([]);
  });

  it('a dispose after over sends nothing more', () => {
    const { h, sent } = harness();
    h.runner.start();
    playUntil(h, isOver(h));
    h.runner.dispose();
    expect(ended(sent)).toHaveLength(1);
    expect(ended(sent)[0]!.result).not.toBe('quit');
  });
});

describe('drills', () => {
  const a = (face: number, copy = 0) => (face - 1) * 2 + copy;
  const b = (face: number, copy = 0) => 18 + (face - 1) * 2 + copy;
  const drill: DrillSetup = {
    deal: {
      hands: [
        [a(3), a(4), b(2)],
        [a(5), b(9)],
      ],
      start: a(1),
      drawTop: [],
      first: 1,
    },
    script: { 1: [{ play: [a(5)] }] },
    twists: {},
    thinkMs: 700,
  };

  it('a tutorial scene sends neither event, even with track wired', () => {
    const { h, sent } = harness({
      seats: 2,
      seed: 77,
      lineup: ['nova'],
      characters: [null, null],
      drill,
    });
    h.runner.start();
    h.sched.advance(3000);
    h.runner.restart();
    h.runner.dispose();
    expect(sent).toEqual([]);
  });
});

describe('a throwing track', () => {
  it('never breaks the match', () => {
    const h = makeHarness(
      { seed: 42 },
      {
        track: () => {
          throw new Error('analytics down');
        },
      },
    );
    h.runner.start();
    playUntil(h, isOver(h));
    expect(h.store.getState().status).toBe('over');
    expect(h.reports).toEqual([]);
  });
});
