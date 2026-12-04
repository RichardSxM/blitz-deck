// Shot Clock in the runner (spec 0010 AC-5 to AC-8, AC-14, AC-15): your timeout on the table and
// its budget, the late timer yield, taps after a timeout, the relaxed clock, pause, the result
// line and the breadcrumb. A 2 seat Blitz table where you never act unless a test says so.

import type { EngineEvent } from '@/engine';

import { BUDGET, INPUT_GRACE_MS, RELAXED_DRAW_MS, RELAXED_TURN_MS } from '../budget';
import { rulesFor, type MatchSetup } from '../runner';
import { makeHarness, playUntil, type Harness } from './support/harness';

const BLITZ: Partial<MatchSetup> = { mode: 'blitz', seats: 2, seed: 11 };

function start(opts: Parameters<typeof makeHarness>[1] = {}): Harness {
  const h = makeHarness(BLITZ, opts);
  h.runner.start();
  return h;
}

/**
 * Advances until your `choose` turn runs with no slam window or BLITZ! window pending, so the
 * next deadline is your turn's, with at least `minLeft` ms on it. Returns that deadline. Active
 * time equals wall time here (no pause yet, the session started at 0).
 */
function cleanTurn(h: Harness, minLeft = 2500): number {
  for (let i = 0; i < 30_000; i++) {
    h.sched.advance(10);
    const v = h.store.getState().view;
    if (
      v &&
      v.current === 0 &&
      v.turn.stage === 'choose' &&
      v.turn.deadline !== null &&
      v.slamWindow === null &&
      v.blitzDeadlines.length === 0 &&
      v.turn.deadline - h.sched.now >= minLeft
    ) {
      return v.turn.deadline;
    }
  }
  throw new Error('no clean turn of yours');
}

const yourTimeouts = (h: Harness) =>
  h.batches.flatMap((b) => b.events).filter((e) => e.type === 'timeout' && e.seat === 0);

const clockCrumbs = (h: Harness) => h.crumbs.filter((c) => c.message === 'clock');

describe('your timeout on the table (spec 0010 AC-6)', () => {
  it('publishes the timeout batch, closes what you had open, and settles on its budget', () => {
    const h = start();
    const deadline = cleanTurn(h);
    const hand = h.store.getState().view?.hand ?? [];
    h.store.setState({ overlay: 'colorPicker', pendingPrism: hand[0] ?? null, blitzArmed: true });

    h.sched.advance(deadline + INPUT_GRACE_MS - h.sched.now);
    const batch = h.batches.find((b) => b.events.some((e) => e.type === 'timeout'));
    expect(batch?.events.map((e) => e.type)).toEqual(['timeout', 'cardDrawn', 'turnStarted']);
    expect(batch?.durations[0]).toBe(BUDGET.timeout);
    expect(BUDGET.timeout).toBe(400);
    const state = h.store.getState();
    expect(state.overlay).toBe('none');
    expect(state.pendingPrism).toBeNull();
    expect(state.blitzArmed).toBe(false);
    expect(state.view?.hand).toHaveLength(hand.length + 1);

    // The next seat's settle waits the whole batch: the beat, the draw, the turn start.
    h.sched.advance(2000);
    const total = (batch?.durations ?? []).reduce((a, b) => a + b, 0);
    const moves = h.runner.replay()?.moves ?? [];
    const at = moves.findIndex((m) => m.type === 'tick' && m.at === deadline);
    expect(moves[at + 1]).toEqual({ type: 'settle', at: deadline + total });
  });
});

describe('the late timer yield (spec 0010 AC-5, AC-15)', () => {
  it('a 300 ms late fire yields once, and a tap stamped before the deadline lands first', () => {
    const h = start();
    const deadline = cleanTurn(h);
    // The deadline timer is due at deadline + grace; a stall makes it fire 300 ms past that.
    h.sched.stall(deadline + INPUT_GRACE_MS + 300 - h.sched.now);
    expect(yourTimeouts(h)).toHaveLength(0);

    // The tap reaches JS during the yield.
    h.runner.tapDraw(deadline - 30);
    h.sched.advance(0);
    const moves = h.runner.replay()?.moves ?? [];
    expect(moves).toContainEqual({ type: 'draw', seat: 0, at: deadline - 30 });
    expect(yourTimeouts(h)).toHaveLength(0);
    expect(clockCrumbs(h)).toEqual([]);
  });

  it('with no tap the timeout runs after the yield; later turn taps are dropped and counted', () => {
    const h = start();
    const deadline = cleanTurn(h);
    h.sched.stall(deadline + INPUT_GRACE_MS + 300 - h.sched.now);
    h.sched.advance(0);
    expect(yourTimeouts(h)).toHaveLength(1);

    // Your turn is over: these taps send nothing and never shake.
    const card = h.store.getState().view?.hand[0];
    h.runner.tapDraw(h.sched.now);
    if (card !== undefined) h.runner.tapCard(card, h.sched.now);
    expect(h.shakes).toEqual([]);
    expect(h.crumbs.filter((c) => c.message === 'human move rejected')).toEqual([]);

    // The breadcrumb goes once the next turn settles.
    h.sched.advance(2000);
    expect(clockCrumbs(h)).toEqual([
      {
        message: 'clock',
        data: {
          stage: 'choose',
          deadline,
          lateMs: 300,
          yielded: true,
          lateTaps: card === undefined ? 1 : 2,
        },
      },
    ]);
  });

  it('an on time fire does not yield', () => {
    const h = start();
    const deadline = cleanTurn(h);
    h.sched.advance(deadline + INPUT_GRACE_MS - h.sched.now);
    expect(yourTimeouts(h)).toHaveLength(1);
    h.sched.advance(2000);
    expect(clockCrumbs(h)[0]?.data).toEqual({
      stage: 'choose',
      deadline,
      lateMs: 0,
      yielded: false,
      lateTaps: 0,
    });
  });

  it('a timeout run by a late tap (not the deadline timer) still records the stall', () => {
    // covers: AC-15. A stall where your tap reaches JS before the deadline timer fires: the
    // tap's catch up runs the timeout, so the timer never measures it. The crumb must not read
    // as an on time fire, since stalls are exactly what AC-15 exists to catch.
    const h = start();
    const deadline = cleanTurn(h);
    const wallTarget = deadline + INPUT_GRACE_MS;
    h.sched.now = wallTarget + 500; // the stall: time jumps, no timer has run yet
    h.runner.tapDraw(h.sched.now);
    expect(yourTimeouts(h)).toHaveLength(1);

    h.sched.advance(2000);
    const data = clockCrumbs(h)[0]?.data;
    expect(data).toMatchObject({ stage: 'choose', deadline, lateTaps: 1 });
    expect(data?.lateMs).toBe(500);
  });

  it('does nothing while paused: a yield pending at pause never runs, the timeout waits', () => {
    const h = start();
    const deadline = cleanTurn(h);
    h.sched.stall(deadline + INPUT_GRACE_MS + 300 - h.sched.now);
    h.runner.pause('button');
    h.sched.advance(5000);
    expect(yourTimeouts(h)).toHaveLength(0);
    h.runner.resume();
    h.sched.advance(INPUT_GRACE_MS);
    expect(yourTimeouts(h)).toHaveLength(1);
  });
});

describe('pause (spec 0010 AC-8)', () => {
  it('freezes the clock in active time: 2 s left before a 10 s pause, 2 s left after', () => {
    const h = start();
    const deadline = cleanTurn(h);
    h.sched.advance(deadline - 2000 - h.sched.now);
    const before = h.store.getState().view?.turn.deadline;
    h.runner.pause('button');
    h.sched.advance(10_000);
    expect(yourTimeouts(h)).toHaveLength(0);
    expect(h.store.getState().view?.turn.deadline).toBe(before);

    h.runner.resume();
    const resumedAt = h.sched.now;
    h.sched.advance(1999);
    expect(yourTimeouts(h)).toHaveLength(0);
    h.sched.advance(1 + INPUT_GRACE_MS);
    const timeout = yourTimeouts(h)[0] as Extract<EngineEvent, { type: 'timeout' }> | undefined;
    expect(timeout?.at).toBe(deadline);
    expect(h.sched.now).toBe(resumedAt + 2000 + INPUT_GRACE_MS);
  });
});

describe('the relaxed clock (spec 0010 AC-7)', () => {
  it('a screen reader on at session start relaxes Blitz clocks; a change waits for the next session', () => {
    let reader = true;
    const h = start({ screenReaderOn: () => reader });
    const rules = h.store.getState().view?.rules;
    expect(rules?.turnMs).toBe(RELAXED_TURN_MS);
    expect(rules?.drawDecisionMs).toBe(RELAXED_DRAW_MS);
    const replay = h.runner.replay();
    expect(replay?.setup.relaxedClock).toBe(true);
    // The replay's setup rebuilds the very ruleset the match ran with.
    expect(replay && rulesFor(replay.setup)).toEqual(rules);

    reader = false;
    h.sched.advance(20_000);
    expect(h.store.getState().view?.rules.turnMs).toBe(RELAXED_TURN_MS);

    h.runner.restart();
    expect(h.store.getState().view?.rules.turnMs).toBe(6000);
    expect(h.runner.replay()?.setup.relaxedClock).toBeUndefined();
  });

  it('leaves Classic alone', () => {
    const h = makeHarness({ mode: 'classic', seats: 2, seed: 11 }, { screenReaderOn: () => true });
    h.runner.start();
    expect(h.store.getState().view?.rules.turnMs).toBe(6000);
    expect(h.store.getState().view?.rules.twists.shotClock).toBe(false);
    expect(h.runner.replay()?.setup.relaxedClock).toBeUndefined();
  });
});

describe('the result line (spec 0010 AC-14)', () => {
  it('Blitz counts your timeouts; Classic has no line', () => {
    const idle = start();
    for (let i = 0; i < 40 * 60 && idle.store.getState().status !== 'over'; i++) {
      idle.sched.advance(1000);
    }
    const result = idle.store.getState().result;
    expect(result?.timeouts).toBeGreaterThan(0);
    expect(result?.timeouts).toBe(
      idle.batches.flatMap((b) => b.events).filter((e) => e.type === 'timeout' && e.seat === 0)
        .length,
    );

    const classic = makeHarness({ mode: 'classic', seats: 2, seed: 11 });
    classic.runner.start();
    playUntil(classic, () => classic.store.getState().status === 'over');
    expect(classic.store.getState().result?.timeouts).toBeNull();
  });
});
