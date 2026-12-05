// Drill sessions and the hold (spec 0013 AC-3, AC-3a): exact deals, scripted bots with a flat
// think time, no slam rolls or late calls, the waiting bot, and a hold that freezes every clock
// while input stays live.

import type { EngineEventType } from '@/engine';

import type { FilteredEvent } from '../events';

import { INPUT_GRACE_MS, RELAXED_TURN_MS, SLAM_FLOOR_MS, sumDurations } from '../budget';
import { rulesFor, type DrillSetup, type MatchSetup } from '../runner';
import { makeHarness, type Harness } from './support/harness';

const a = (face: number, copy = 0) => (face - 1) * 2 + copy;
const b = (face: number, copy = 0) => 18 + (face - 1) * 2 + copy;
const BOMB = 104;

function drillSetup(drill: DrillSetup, extra: Partial<MatchSetup> = {}): Partial<MatchSetup> {
  return {
    seats: 2,
    mode: 'blitz',
    difficulty: 'easy',
    seed: 77,
    lineup: ['nova'],
    characters: [null, null],
    drill,
    ...extra,
  };
}

function startDrill(drill: DrillSetup, extra: Partial<MatchSetup> = {}, sr = false): Harness {
  const h = makeHarness(drillSetup(drill, extra), { screenReaderOn: () => sr });
  h.runner.start();
  return h;
}

const events = (h: Harness): FilteredEvent[] => h.batches.flatMap((x) => x.events);
const has = (h: Harness, type: EngineEventType, pred: (e: FilteredEvent) => boolean = () => true) =>
  events(h).some((e) => e.type === type && pred(e));

/** Advances in small steps until `done` (or throws after `maxMs`). */
function until(h: Harness, done: () => boolean, maxMs = 30_000): void {
  const end = h.sched.now + maxMs;
  while (!done()) {
    if (h.sched.now >= end) throw new Error('condition never met');
    h.sched.advance(10);
  }
}

const yourChoose = (h: Harness) => {
  const v = h.store.getState().view;
  return v?.current === 0 && v.turn.stage === 'choose';
};

describe('drill sessions (spec 0013 AC-3)', () => {
  const basic: DrillSetup = {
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

  it('deals exactly and plays the script after the flat think time', () => {
    const h = startDrill(basic);
    until(h, () => has(h, 'cardsPlayed'));
    const v = h.store.getState().view;
    expect(v?.hand).toEqual([a(3), a(4), b(2)]);
    const played = events(h).find((e) => e.type === 'cardsPlayed');
    expect(played).toMatchObject({ seat: 1, cards: [a(5)] });
    // Created at 0, settled after the deal batch's budget, then exactly 700 ms of think.
    const settleAt = sumDurations(h.batches[0]?.durations ?? []);
    expect(played?.at).toBe(settleAt + 700);
    expect(h.reports).toEqual([]);
  });

  it('seats the characters it is given and keeps the setup replayable', () => {
    const h = startDrill(
      { ...basic, twists: { meter: true }, deal: { ...basic.deal, meters: [5, 0] } },
      { characters: ['frostbyte', null], character: 'aegis' },
    );
    expect(h.store.getState().view?.characterId).toBe('frostbyte');
    expect(h.store.getState().view?.meter).toBe(5);
    expect(h.runner.replay()?.setup.drill?.deal.first).toBe(1);
    expect(h.runner.replay()?.setup.characters).toEqual(['frostbyte', null]);
  });

  it('builds its rules from its own twists and timings, relaxed on top', () => {
    const drill: DrillSetup = { ...basic, twists: { shotClock: true }, turnMs: 9000, fuseMs: 8000 };
    const rules = rulesFor({ seats: 2, mode: 'blitz', drill });
    expect(rules.twists).toEqual({
      chains: false,
      meter: false,
      slamIn: false,
      shotClock: true,
      bomb: false,
    });
    expect(rules.turnMs).toBe(9000);
    expect([rules.fuseMinMs, rules.fuseMaxMs]).toEqual([8000, 8000]);
    const relaxed = rulesFor({ seats: 2, mode: 'blitz', drill, relaxedClock: true });
    expect(relaxed.turnMs).toBe(RELAXED_TURN_MS);
  });

  it('publishes the relaxed clock for the director', () => {
    expect(startDrill(basic, {}, true).store.getState().relaxedClock).toBe(true);
    expect(startDrill(basic, {}, false).store.getState().relaxedClock).toBe(false);
  });

  it('throws without a seed, lineup or characters', () => {
    expect(() => makeHarness({ ...drillSetup(basic), characters: undefined })).toThrow();
    expect(() => makeHarness({ ...drillSetup(basic), lineup: undefined })).toThrow();
    expect(() => makeHarness({ ...drillSetup(basic), seed: undefined })).toThrow();
  });

  it('a waiting bot queues nothing, and its clock runs it out', () => {
    const h = startDrill({
      ...basic,
      script: { 1: [{ wait: true }] },
      twists: { shotClock: true },
      turnMs: 6000,
    });
    h.sched.advance(5000);
    expect(has(h, 'cardsPlayed')).toBe(false);
    until(h, () => has(h, 'timeout', (e) => e.type === 'timeout' && e.seat === 1));
    until(h, () => yourChoose(h));
    expect(h.reports).toEqual([]);
  });

  it('a used up script falls back and leaves one breadcrumb', () => {
    const h = startDrill({ ...basic, script: { 1: [] } });
    until(h, () => has(h, 'cardsPlayed'));
    expect(h.crumbs.filter((c) => c.message === 'script ran out')).toHaveLength(1);
  });

  it('never rolls a bot slam', () => {
    // You play a 5 whose exact twin Nova holds: a real bot could slam it; a scripted one never.
    const h = startDrill({
      deal: {
        hands: [
          [a(5), a(7), b(2)],
          [a(5, 1), a(8), b(9)],
        ],
        start: a(1),
        drawTop: [],
        first: 0,
      },
      script: { 1: [{ play: [a(8)] }] },
      twists: { slamIn: true },
      thinkMs: 700,
    });
    until(h, () => yourChoose(h));
    h.runner.tapCard(a(5), h.sched.now);
    h.sched.advance(4000);
    expect(has(h, 'slamWon')).toBe(false);
    expect(has(h, 'cardsPlayed', (e) => e.type === 'cardsPlayed' && e.seat === 1)).toBe(true);
    expect(h.reports).toEqual([]);
  });

  it('restart replays the same seed', () => {
    const h = startDrill(basic);
    const first = h.runner.replay()?.seed;
    h.runner.restart();
    expect(h.runner.replay()?.seed).toBe(first);
  });
});

describe('hold (spec 0013 AC-3a)', () => {
  it('a held slam window is claimed by a tap and won when released', () => {
    const h = startDrill({
      deal: {
        hands: [
          [a(5, 1), a(7), b(2)],
          [a(5), b(8), b(9)],
        ],
        start: a(1),
        drawTop: [],
        first: 1,
      },
      script: { 1: [{ play: [a(5)] }] },
      twists: { slamIn: true },
      thinkMs: 700,
    });
    let opensAt: number | null = null;
    h.runner.subscribe((batch) => {
      const open = batch.events.find((e) => e.type === 'slamWindowOpened');
      if (open?.type === 'slamWindowOpened') {
        opensAt = open.opensAt;
        h.runner.hold(true);
      }
    });
    until(h, () => opensAt !== null);
    expect(h.store.getState().onHold).toBe(true);
    h.sched.advance(5000);
    expect(has(h, 'slamWindowClosed')).toBe(false);
    h.runner.tapCard(a(5, 1), h.sched.now);
    expect(h.store.getState().slam?.mine).toBe('claimed');
    h.runner.hold(false);
    until(h, () => has(h, 'slamWon'));
    const won = events(h).find((e) => e.type === 'slamWon');
    expect(won).toMatchObject({ seat: 0, card: a(5, 1) });
    expect(won?.at).toBeGreaterThanOrEqual((opensAt ?? 0) + SLAM_FLOOR_MS);
  });

  it('a held BLITZ! window waits, and a call while held lands', () => {
    const drill: DrillSetup = {
      deal: {
        hands: [
          [a(3), a(4)],
          [b(5), b(6), b(7)],
        ],
        start: a(1),
        drawTop: [b(1)],
        first: 0,
      },
      script: { 1: [{ draw: true }] },
      twists: {},
      thinkMs: 700,
    };
    const holdOnWindow = (h: Harness) => {
      let held = false;
      h.runner.subscribe((batch) => {
        if (!held && batch.view.blitzDeadlines.some((w) => w.seat === 0 && w.deadline !== null)) {
          held = true;
          h.runner.hold(true);
        }
      });
      return () => held;
    };

    const missed = startDrill(drill);
    const heldA = holdOnWindow(missed);
    until(missed, () => yourChoose(missed));
    missed.runner.tapCard(a(3), missed.sched.now);
    until(missed, heldA);
    missed.sched.advance(10_000);
    expect(has(missed, 'blitzMissed')).toBe(false);
    missed.runner.hold(false);
    until(missed, () => has(missed, 'blitzMissed'));

    const called = startDrill(drill);
    const heldB = holdOnWindow(called);
    until(called, () => yourChoose(called));
    called.runner.tapCard(a(3), called.sched.now);
    until(called, heldB);
    called.sched.advance(10_000);
    called.runner.tapBlitz(called.sched.now);
    expect(has(called, 'blitzCalled', (e) => e.type === 'blitzCalled' && e.seat === 0)).toBe(true);
    called.runner.hold(false);
    called.sched.advance(5000);
    expect(has(called, 'blitzMissed')).toBe(false);
  });

  it('a held fuse never burns down', () => {
    const h = startDrill({
      deal: {
        hands: [
          [b(3), b(4)],
          [BOMB, b(8)],
        ],
        start: a(1),
        drawTop: [],
        first: 1,
      },
      script: { 1: [{ play: [BOMB] }] },
      twists: { bomb: true },
      fuseMs: 8000,
      thinkMs: 700,
    });
    until(h, () => h.store.getState().view?.bomb?.explodesAt != null);
    h.runner.hold(true);
    h.sched.advance(30_000);
    expect(has(h, 'bombExploded')).toBe(false);
    h.runner.hold(false);
    until(
      h,
      () => has(h, 'bombExploded', (e) => e.type === 'bombExploded' && e.holder === 0),
      9000,
    );
  });

  describe('with the shot clock', () => {
    const clockDrill: DrillSetup = {
      deal: {
        hands: [
          [a(3), a(4), b(2)],
          [b(5), b(9)],
        ],
        start: a(1),
        drawTop: [],
        first: 0,
      },
      script: { 1: [] },
      twists: { shotClock: true },
      turnMs: 6000,
      thinkMs: 700,
    };

    /** Your first turn's deadline, held right away. Returns the ms left on it. */
    function holdOnYourTurn(h: Harness): number {
      until(h, () => yourChoose(h));
      const deadline = h.store.getState().view?.turn.deadline as number;
      h.runner.hold(true);
      const clock = h.store.getState().clock;
      expect(clock?.pausedAtMs).toBe(h.sched.now);
      return deadline - (h.sched.now - (clock?.originMs ?? 0) - (clock?.pausedTotalMs ?? 0));
    }

    const timedOut = (h: Harness) => has(h, 'timeout', (e) => e.type === 'timeout' && e.seat === 0);

    it('a held deadline waits and keeps what was left', () => {
      const h = startDrill(clockDrill);
      const left = holdOnYourTurn(h);
      h.sched.advance(60_000);
      expect(timedOut(h)).toBe(false);
      h.runner.hold(false);
      h.sched.advance(left - 50);
      expect(timedOut(h)).toBe(false);
      h.sched.advance(50 + INPUT_GRACE_MS + 10);
      expect(timedOut(h)).toBe(true);
    });

    it('accepts input while held', () => {
      const h = startDrill(clockDrill);
      holdOnYourTurn(h);
      h.sched.advance(10_000);
      h.runner.tapCard(a(3), h.sched.now);
      expect(has(h, 'cardsPlayed', (e) => e.type === 'cardsPlayed' && e.seat === 0)).toBe(true);
      expect(h.store.getState().status).toBe('playing');
    });

    it('pause during a hold pauses, and resume returns to held', () => {
      const h = startDrill(clockDrill);
      const left = holdOnYourTurn(h);
      h.sched.advance(1000);
      h.runner.pause('button');
      expect(h.store.getState()).toMatchObject({
        status: 'paused',
        overlay: 'pause',
        onHold: true,
      });
      h.runner.tapCard(a(3), h.sched.now);
      expect(has(h, 'cardsPlayed', (e) => e.type === 'cardsPlayed' && e.seat === 0)).toBe(false);
      h.sched.advance(5000);
      h.runner.resume();
      expect(h.store.getState()).toMatchObject({
        status: 'playing',
        overlay: 'none',
        onHold: true,
      });
      h.sched.advance(30_000);
      expect(timedOut(h)).toBe(false);
      h.runner.hold(false);
      h.sched.advance(left - 50);
      expect(timedOut(h)).toBe(false);
      h.sched.advance(50 + INPUT_GRACE_MS + 10);
      expect(timedOut(h)).toBe(true);
    });

    it('release during a pause clears the hold, and resume runs normally', () => {
      const h = startDrill(clockDrill);
      const left = holdOnYourTurn(h);
      h.sched.advance(1000);
      h.runner.pause('button');
      h.runner.hold(false);
      expect(h.store.getState()).toMatchObject({ status: 'paused', onHold: false });
      h.sched.advance(30_000);
      expect(timedOut(h)).toBe(false);
      h.runner.resume();
      h.sched.advance(left - 50);
      expect(timedOut(h)).toBe(false);
      h.sched.advance(50 + INPUT_GRACE_MS + 10);
      expect(timedOut(h)).toBe(true);
    });

    it('is idempotent', () => {
      const h = startDrill(clockDrill);
      const left = holdOnYourTurn(h);
      h.sched.advance(2000);
      h.runner.hold(true);
      h.sched.advance(2000);
      h.runner.hold(false);
      h.runner.hold(false);
      h.sched.advance(left - 50);
      expect(timedOut(h)).toBe(false);
      h.sched.advance(50 + INPUT_GRACE_MS + 10);
      expect(timedOut(h)).toBe(true);
    });
  });
});
