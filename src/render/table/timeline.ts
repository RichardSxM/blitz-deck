/**
 * The table timeline (spec 0004, Decision and Publish). It turns each runner `EventBatch` into
 * card flights timed by the batch's presentation budget, and holds back what the piles and the
 * opponent fans show until the cards land. At the end of the newest batch it snaps everything
 * to the batch's `view`, so a dropped or overlapped batch never strands a card.
 *
 * Only card motion waits here. Controls and the HUD read the match store directly. Flights are
 * spawned at move speed; the motion itself runs on the UI thread (`Flights.tsx`, `Hand.tsx`).
 */
import { cardOf, type CardId, type Color, type PlayerView } from '@/engine';
import { CHAIN_STAGGER_MS, cardsPlayedMs } from '@/match/budget';
import type { EventBatch, FilteredEvent } from '@/match/events';
import { createStore, opponent, slamFx, type Store } from '@/ui/theme';

import { handSlots, PILES, seatAnchor, SM_SCALE, sortHand, type Point } from './layout';

export interface Flight {
  key: string;
  /** null flies a card back. */
  cardId: CardId | null;
  chosenColor?: Color;
  from: Point;
  to: Point;
  /** Relative to an `md` card. */
  fromScale: number;
  toScale: number;
  fromRotate: number;
  /** Wall clock (`performance.now()`) the flight starts and lands. */
  startMs: number;
  endMs: number;
  /**
   * Shown at `from` while it waits to start. Your chain's cards have already left the hand, so
   * they wait in view at their slot (spec 0007, AC-10); other delayed flights stay hidden.
   */
  visibleBeforeStart?: boolean;
  /** Under Reduce Motion, fade in at `to` instead of flying (the slam snap, spec 0009 AC-13). */
  fadeWhenReduced?: boolean;
}

/** A card flying into your hand: the hand card itself makes the trip when it mounts. */
export interface Arrival {
  from: Point;
  startMs: number;
  endMs: number;
}

export interface Shown {
  /** What the discard shows: the top card once its flight has landed. */
  topCard: CardId | null;
  topColor: Color | null;
  /** The card under the top, for depth. */
  underCard: CardId | null;
  /** Cards in each seat's fan (seat 0 unused: your hand reads the store). */
  counts: number[];
}

export interface TimelineState {
  generation: number;
  flights: Flight[];
  shown: Shown;
}

export interface TimelineDeps {
  now(): number;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
}

export interface Timeline {
  store: Store<TimelineState>;
  ingest(batch: EventBatch): void;
  /** The arrival planned for a card entering your hand (cleared when its batch ends). */
  arrivalFor(cardId: CardId): Arrival | undefined;
  dispose(): void;
}

const EMPTY: Shown = { topCard: null, topColor: null, underCard: null, counts: [] };

/** Seat 0's flights start at its hand slot; draws fly from the pile. */
const FLIGHT_MAX_MS = 240;
const DEAL_FLIGHT_MS = 300;

function colorOf(card: CardId, chosen: Color | null): Color | null {
  return cardOf(card).color ?? chosen;
}

function shownFrom(view: PlayerView, prev: Shown): Shown {
  const changed = prev.topCard !== view.topCard;
  return {
    topCard: view.topCard,
    topColor: colorOf(view.topCard, view.activeColor),
    underCard: changed ? prev.topCard : prev.underCard,
    counts: view.seats.map((s) => s.handCount),
  };
}

export function createTimeline(deps: TimelineDeps): Timeline {
  const store = createStore<TimelineState>({ generation: -1, flights: [], shown: EMPTY });
  const arrivals = new Map<CardId, Arrival>();
  const handles = new Set<unknown>();
  let lastView: PlayerView | null = null;
  let latestBatch = 0;

  function later(ms: number, fn: () => void): void {
    const handle = deps.setTimer(
      () => {
        handles.delete(handle);
        fn();
      },
      Math.max(0, ms),
    );
    handles.add(handle);
  }

  function clearAll(): void {
    for (const handle of handles) deps.clearTimer(handle);
    handles.clear();
    arrivals.clear();
  }

  function update(fn: (s: TimelineState) => TimelineState): void {
    store.set(fn(store.get()));
  }

  function editShown(fn: (shown: Shown) => Shown): void {
    update((s) => ({ ...s, shown: fn(s.shown) }));
  }

  function bumpCount(seat: number, by: number): void {
    editShown((shown) => {
      const counts = [...shown.counts];
      counts[seat] = Math.max(0, (counts[seat] ?? 0) + by);
      return { ...shown, counts };
    });
  }

  function land(card: CardId, color: Color | null): void {
    editShown((shown) => ({
      ...shown,
      underCard: shown.topCard,
      topCard: card,
      topColor: colorOf(card, color),
    }));
  }

  /** Adds a flight now and removes it (running `onLand`) when it lands. */
  function fly(flight: Flight, onLand?: () => void): void {
    update((s) => ({ ...s, flights: [...s.flights, flight] }));
    later(flight.endMs - deps.now(), () => {
      update((s) => ({ ...s, flights: s.flights.filter((f) => f.key !== flight.key) }));
      onLand?.();
    });
  }

  function handSlotOf(card: CardId): { at: Point; rotate: number } {
    const order = sortHand(lastView?.hand ?? []);
    const slot = handSlots(order.length)[order.indexOf(card)];
    return slot ? { at: slot, rotate: slot.rotate } : { at: seatAnchor(4, 0), rotate: 0 };
  }

  function ingest(batch: EventBatch): void {
    const state = store.get();
    if (batch.generation !== state.generation) {
      clearAll();
      lastView = null;
      store.set({ generation: batch.generation, flights: [], shown: EMPTY });
    }
    latestBatch = batch.id;

    const t0 = deps.now();
    const seats = batch.view.seats.length;
    const { events, durations } = batch;
    const offsets: number[] = [];
    let total = 0;
    for (const ms of durations) {
      offsets.push(total);
      total += ms;
    }

    events.forEach((event, i) => {
      const at = t0 + (offsets[i] ?? 0);
      const ms = durations[i] ?? 0;
      plan(batch, event, i, at, ms, seats);
    });

    lastView = batch.view;
    const id = batch.id;
    later(total, () => {
      if (id !== latestBatch) return;
      arrivals.clear();
      update((s) => ({ ...s, flights: [], shown: shownFrom(batch.view, s.shown) }));
    });
  }

  function plan(
    batch: EventBatch,
    event: FilteredEvent,
    index: number,
    at: number,
    ms: number,
    seats: number,
  ): void {
    const key = `${batch.id}-${index}`;
    switch (event.type) {
      case 'dealt':
        planDeal(batch, event.handCounts, at, ms, seats);
        return;
      case 'startCardFlipped':
        fly(
          {
            key,
            cardId: event.card,
            from: PILES.draw,
            to: PILES.discard,
            fromScale: 1,
            toScale: 1,
            fromRotate: 0,
            startMs: at,
            endMs: at + ms,
          },
          () => land(event.card, batch.view.activeColor),
        );
        return;
      case 'cardsPlayed': {
        const chosen = batch.events.find(
          (e): e is Extract<FilteredEvent, { type: 'colorChosen' }> =>
            e.type === 'colorChosen' && e.seat === event.seat,
        )?.color;
        // A chain staggers its flights in play order (spec 0007, AC-10). `ms` is the batch's
        // possibly compressed budget, so the stagger and the flight shrink with it.
        const n = event.cards.length;
        const squeeze = ms / cardsPlayedMs(n);
        const stagger = CHAIN_STAGGER_MS * squeeze;
        const flightMs = Math.min(FLIGHT_MAX_MS, (ms - stagger * (n - 1)) * (2 / 3));
        event.cards.forEach((card, k) => {
          const mine = event.seat === 0;
          const startMs = at + stagger * k;
          const origin = mine ? handSlotOf(card) : null;
          const flight: Flight = {
            key: `${key}-${k}`,
            cardId: card,
            from: origin?.at ?? seatAnchor(seats, event.seat),
            to: PILES.discard,
            fromScale: mine ? 1 : SM_SCALE,
            toScale: 1,
            fromRotate: origin?.rotate ?? 0,
            startMs,
            endMs: startMs + flightMs,
          };
          if (chosen) flight.chosenColor = chosen;
          if (mine) flight.visibleBeforeStart = true;
          if (!mine) later(startMs - deps.now(), () => bumpCount(event.seat, -1));
          fly(flight, () => land(card, chosen ?? null));
        });
        return;
      }
      case 'slamWon': {
        // Spec 0009 AC-13: the twin snaps from the slammer to the pile, inside `slamWon`'s budget.
        const mine = event.seat === 0;
        const origin = mine ? handSlotOf(event.card) : null;
        const flightMs = Math.min(slamFx.snapMs, ms > 0 ? ms : slamFx.snapMs);
        if (!mine) bumpCount(event.seat, -1);
        fly(
          {
            key,
            cardId: event.card,
            from: origin?.at ?? seatAnchor(seats, event.seat),
            to: PILES.discard,
            fromScale: mine ? 1 : SM_SCALE,
            toScale: 1,
            fromRotate: origin?.rotate ?? 0,
            startMs: at,
            endMs: at + flightMs,
            fadeWhenReduced: true,
          },
          () => land(event.card, null),
        );
        return;
      }
      case 'cardDrawn': {
        const { startMs, endMs } = drawTiming(batch, event, index, at, ms);
        planDraw(`${key}`, event.seat, event.card, startMs, endMs, seats);
        return;
      }
      default:
        return;
    }
  }

  /** Penalty draws cost 0 and fly during their `penaltyTaken`, one after another. */
  function drawTiming(
    batch: EventBatch,
    event: Extract<FilteredEvent, { type: 'cardDrawn' }>,
    index: number,
    at: number,
    ms: number,
  ): { startMs: number; endMs: number } {
    if (event.reason !== 'penalty') {
      return { startMs: at, endMs: at + (ms > 0 ? ms : FLIGHT_MAX_MS) };
    }
    const events = batch.events;
    let taken = -1;
    for (let j = index + 1; j < events.length; j++) {
      const e = events[j];
      if (e?.type === 'penaltyTaken' && e.seat === event.seat) {
        taken = j;
        break;
      }
    }
    const takenEvent = events[taken];
    const takenMs = batch.durations[taken] ?? 0;
    const count = takenEvent?.type === 'penaltyTaken' ? Math.max(1, takenEvent.drawn) : 1;
    let k = 0;
    for (let j = index - 1; j >= 0; j--) {
      const e = events[j];
      if (e?.type !== 'cardDrawn' || e.reason !== 'penalty' || e.seat !== event.seat) break;
      k += 1;
    }
    const per = takenMs > 0 ? takenMs / count : FLIGHT_MAX_MS / 2;
    const startMs = at + k * per;
    return { startMs, endMs: startMs + Math.max(per, Math.min(FLIGHT_MAX_MS, takenMs - k * per)) };
  }

  function planDraw(
    key: string,
    seat: number,
    card: CardId | null,
    startMs: number,
    endMs: number,
    seats: number,
  ): void {
    if (seat === 0) {
      if (card !== null) arrivals.set(card, { from: PILES.draw, startMs, endMs });
      return;
    }
    fly(
      {
        key,
        cardId: null,
        from: PILES.draw,
        to: seatAnchor(seats, seat),
        fromScale: 1,
        toScale: SM_SCALE,
        fromRotate: 0,
        startMs,
        endMs,
      },
      () => bumpCount(seat, 1),
    );
  }

  function planDeal(
    batch: EventBatch,
    handCounts: number[],
    at: number,
    ms: number,
    seats: number,
  ): void {
    const yours = sortHand(batch.view.hand);
    const rounds = Math.max(0, ...handCounts);
    const cards = handCounts.reduce((sum, n) => sum + n, 0);
    const flightMs = Math.min(DEAL_FLIGHT_MS, ms * 0.3);
    const gap = cards > 1 ? (ms - flightMs) / (cards - 1) : 0;
    editShown((shown) => ({ ...shown, counts: handCounts.map(() => 0) }));
    let k = 0;
    for (let round = 0; round < rounds; round++) {
      for (let step = 1; step <= seats; step++) {
        const seat = step % seats;
        if (round >= (handCounts[seat] ?? 0)) continue;
        const startMs = at + k * gap;
        k += 1;
        if (seat === 0) {
          const card = yours[round];
          if (card !== undefined) {
            arrivals.set(card, { from: PILES.draw, startMs, endMs: startMs + flightMs });
          }
        } else if (round < opponent.maxBacks) {
          planDraw(
            `${batch.id}-deal-${seat}-${round}`,
            seat,
            null,
            startMs,
            startMs + flightMs,
            seats,
          );
        } else {
          later(startMs + flightMs - deps.now(), () => bumpCount(seat, 1));
        }
      }
    }
  }

  return {
    store,
    ingest,
    arrivalFor(cardId) {
      return arrivals.get(cardId);
    },
    dispose() {
      clearAll();
      update((s) => ({ ...s, flights: [] }));
    },
  };
}
