// Spec 0007, AC-10: a chain's cards fly to the discard in play order, each starting 90 ms after
// the one before, the last landing on top, all inside the `cardsPlayed` budget (compressed with
// the rest of the batch when it runs over the cap).
import { builtTwists, createMatch, resolveRules, view, type CardId } from '@/engine';
import { batchDurations, CHAIN_STAGGER_MS } from '@/match/budget';
import type { EventBatch, FilteredEvent } from '@/match/events';

import { createTimeline } from '../timeline';

function makeTimeline() {
  let now = 1000;
  const timers: { at: number; fn: () => void }[] = [];
  const timeline = createTimeline({
    now: () => now,
    setTimer: (fn, ms) => {
      const t = { at: now + ms, fn };
      timers.push(t);
      return t;
    },
    clearTimer: () => {},
  });
  const advance = (ms: number) => {
    now += ms;
    for (const t of [...timers].sort((a, b) => a.at - b.at)) {
      if (t.at > now) continue;
      timers.splice(timers.indexOf(t), 1);
      t.fn();
    }
  };
  return { timeline, advance, start: now };
}

function batch(events: FilteredEvent[], id = 1): EventBatch {
  const rules = resolveRules('classic', { seats: 4, twists: builtTwists() });
  const v = view(createMatch({ seed: 4, rules }).state, 0);
  return {
    id,
    generation: 1,
    startAt: 0,
    events,
    durations: batchDurations(events),
    view: { ...v, topCard: (events[0] as { cards: CardId[] }).cards.at(-1) as CardId },
    immediate: false,
  };
}

const played = (cards: CardId[]): FilteredEvent =>
  ({ type: 'cardsPlayed', seat: 2, cards, at: 0 }) as unknown as FilteredEvent;

describe('chain flights (AC-10)', () => {
  it('staggers a chain by 90 ms in play order, each landing within the budget', () => {
    const { timeline, advance, start } = makeTimeline();
    const cards = [10, 11, 12, 13];
    const b = batch([played(cards)]);
    timeline.ingest(b);

    const flights = timeline.store.get().flights.filter((f) => f.cardId !== null);
    expect(flights.map((f) => f.cardId)).toEqual(cards);
    flights.forEach((f, k) => {
      expect(f.startMs).toBeCloseTo(start + CHAIN_STAGGER_MS * k);
      expect(f.endMs).toBeLessThanOrEqual(start + (b.durations[0] ?? 0));
      expect(f.endMs - f.startMs).toBeLessThanOrEqual(240);
    });

    // Cards land one by one; the last collected ends on top.
    const tops: (CardId | null)[] = [];
    const off = timeline.store.subscribe(() => tops.push(timeline.store.get().shown.topCard));
    advance(1000);
    off();
    expect([...new Set(tops.filter((t) => t !== null))]).toEqual(cards);
  });

  it('a single card keeps the Release 1 timing', () => {
    const { timeline, start } = makeTimeline();
    timeline.ingest(batch([played([7])]));
    const [flight] = timeline.store.get().flights;
    expect(flight?.startMs).toBe(start);
    expect((flight?.endMs ?? 0) - start).toBe(240);
  });

  it('shrinks the stagger with the batch when it is compressed', () => {
    const { timeline, start } = makeTimeline();
    const long = [20, 21, 22, 23, 24, 25, 26, 27, 28];
    const events = [played(long), played([30, 31, 32, 33, 34, 35, 36, 37, 38]), played([40])];
    const b = batch(events);
    const squeeze = (b.durations[0] ?? 0) / (360 + 90 * 8);
    expect(squeeze).toBeLessThan(1);
    timeline.ingest(b);
    const first = timeline.store.get().flights.filter((f) => long.includes(f.cardId ?? -1));
    expect(first[1]?.startMs).toBeCloseTo(start + CHAIN_STAGGER_MS * squeeze);
    expect(first.at(-1)?.endMs).toBeLessThanOrEqual(start + (b.durations[0] ?? 0) + 1e-6);
  });
});

// Your chain's cards leave the hand when the view publishes, so a delayed flight must show at its
// hand slot until it starts, or the card blinks out for up to 270 ms. A rival's waiting card would
// sit on its chip, so it stays hidden until it starts.
describe('waiting chain cards (AC-10)', () => {
  const playedBy = (seat: number, cards: CardId[]): FilteredEvent =>
    ({ type: 'cardsPlayed', seat, cards, at: 0 }) as unknown as FilteredEvent;

  it('keeps your own waiting cards in view at their hand slot', () => {
    const { timeline } = makeTimeline();
    timeline.ingest(batch([playedBy(0, [10, 11, 12, 13])]));
    const flights = timeline.store.get().flights.filter((f) => f.cardId !== null);
    expect(flights.map((f) => f.visibleBeforeStart)).toEqual([true, true, true, true]);
  });

  it('keeps a rival chain hidden until each card starts', () => {
    const { timeline } = makeTimeline();
    timeline.ingest(batch([playedBy(2, [10, 11, 12, 13])]));
    const flights = timeline.store.get().flights.filter((f) => f.cardId !== null);
    expect(flights.map((f) => f.visibleBeforeStart ?? false)).toEqual([false, false, false, false]);
  });
});
