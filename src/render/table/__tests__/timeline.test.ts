// The table timeline and layout (spec 0004, AC-3, AC-9): flights land within their batch, the
// piles and fans snap to the runner's view when a batch ends, and the hand order and strips hold.
import { cardOf, CLASSIC_DECK_SIZE, COLORS } from '@/engine';
import { makeHarness, playUntil } from '@/match/__tests__/support/harness';
import { hand } from '@/ui/theme';

import { handSlots, handStrip, PILES, sortHand } from '../layout';
import { createTimeline, type Timeline } from '../timeline';

/** dealt 1200 + startCardFlipped 300 + turnStarted 240. */
const DEAL_BATCH_MS = 1740;

function setup(seats: 2 | 3 | 4 = 4) {
  const h = makeHarness({ seats });
  const timeline: Timeline = createTimeline({
    now: h.sched.clock,
    setTimer: h.sched.setTimer,
    clearTimer: h.sched.clearTimer,
  });
  h.runner.subscribe(timeline.ingest);
  return { h, timeline };
}

function expectSnapped(h: ReturnType<typeof setup>['h'], timeline: Timeline) {
  const view = h.store.getState().view;
  const { shown, flights } = timeline.store.get();
  expect(view).not.toBeNull();
  expect(flights).toEqual([]);
  expect(shown.topCard).toBe(view?.topCard);
  expect(shown.counts).toEqual(view?.seats.map((s) => s.handCount));
}

describe('timeline', () => {
  it('deals your cards as arrivals and the rest as flights, then snaps to the view', () => {
    const { h, timeline } = setup();
    h.runner.start();
    const view = h.store.getState().view;
    expect(view).not.toBeNull();
    for (const card of view?.hand ?? []) {
      const arrival = timeline.arrivalFor(card);
      expect(arrival).toBeDefined();
      expect(arrival?.endMs).toBeLessThanOrEqual(1200);
    }
    // Opponents' backs fly (at most `maxBacks` each), plus the start card; the discard waits.
    const flights = timeline.store.get().flights;
    expect(flights.filter((f) => f.cardId === null)).toHaveLength(21);
    expect(flights.filter((f) => f.cardId !== null)).toHaveLength(1);
    expect(timeline.store.get().shown.topCard).toBeNull();

    h.sched.advance(DEAL_BATCH_MS);
    expectSnapped(h, timeline);
    expect(timeline.arrivalFor(view?.hand[0] ?? -1)).toBeUndefined();
  });

  it('flies each play to the discard within 240 ms and shows it once it lands', () => {
    const { h, timeline } = setup(2);
    h.runner.start();
    h.sched.advance(DEAL_BATCH_MS);
    const plays: { card: number; endMs: number }[] = [];
    const off = timeline.store.subscribe(() => {
      for (const f of timeline.store.get().flights) {
        if (f.cardId === null || f.to.x !== PILES.discard.x) continue;
        expect(f.endMs - f.startMs).toBeLessThanOrEqual(240);
        if (!plays.some((p) => p.card === f.cardId)) plays.push({ card: f.cardId, endMs: f.endMs });
      }
    });
    playUntil(h, () => plays.length >= 3, { maxMs: 60_000 });
    off();
    expect(plays.length).toBeGreaterThanOrEqual(3);
    const last = plays[plays.length - 1];
    h.sched.advance(Math.max(0, (last?.endMs ?? 0) - h.sched.now));
    expect(timeline.store.get().shown.topCard).toBe(last?.card);
  });

  it('ends a full match snapped to the final view with no flight left', () => {
    const { h, timeline } = setup(4);
    h.runner.start();
    playUntil(h, () => h.store.getState().status === 'over');
    expect(h.store.getState().status).toBe('over');
    h.sched.advance(3000);
    expectSnapped(h, timeline);
    expect(h.reports).toEqual([]);
  });

  it('resets on a rematch (new generation)', () => {
    const { h, timeline } = setup();
    h.runner.start();
    h.sched.advance(1500);
    const before = timeline.store.get().generation;
    h.runner.restart();
    expect(timeline.store.get().generation).not.toBe(before);
    expect(timeline.store.get().shown.topCard).toBeNull();
    h.sched.advance(DEAL_BATCH_MS);
    expectSnapped(h, timeline);
  });
});

describe('hand layout', () => {
  it('sorts by color, numbers ascending, then actions, then wilds', () => {
    const ids = Array.from({ length: CLASSIC_DECK_SIZE }, (_, i) => i);
    const sorted = sortHand([...ids].reverse());
    const actionRank: Record<string, number> = { skip: 10, reverse: 11, draw2: 12 };
    const rank = (id: number) => {
      const c = cardOf(id);
      if (c.color === null) return 1000 + (c.face === 'wild' ? 0 : 1);
      const face = typeof c.face === 'number' ? c.face : (actionRank[c.face] ?? 13);
      return COLORS.indexOf(c.color) * 100 + face;
    };
    for (let i = 1; i < sorted.length; i++) {
      expect(rank(sorted[i - 1] ?? 0)).toBeLessThanOrEqual(rank(sorted[i] ?? 0));
    }
  });

  it(`keeps every strip at least ${hand.minStrip} up to rowMax cards`, () => {
    for (let n = 1; n <= hand.rowMax; n++) {
      expect(handSlots(n)).toHaveLength(n);
      expect(handStrip(n)).toBeGreaterThanOrEqual(hand.minStrip);
    }
  });
});
