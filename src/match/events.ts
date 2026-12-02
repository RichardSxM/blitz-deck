// What seat 0 may see of the event stream (spec 0004, AC-15).

import type { CardId, EngineEvent, PlayerView, Seat } from '@/engine';

type CardDrawnEvent = Extract<EngineEvent, { type: 'cardDrawn' }>;

/** `EngineEvent`, except another seat's `cardDrawn` carries `card: null`. */
export type FilteredEvent =
  Exclude<EngineEvent, CardDrawnEvent> | (Omit<CardDrawnEvent, 'card'> & { card: CardId | null });

/** Strips every card id that is private to another seat. */
export function filterEvents(events: readonly EngineEvent[], seat: Seat): FilteredEvent[] {
  return events.map((e) => (e.type === 'cardDrawn' && e.seat !== seat ? { ...e, card: null } : e));
}

/** One applied move's events, handed to the timeline (a subscription, never React state). */
export interface EventBatch {
  id: number;
  generation: number;
  /** Active match time the batch starts at (the move's `at`). */
  startAt: number;
  events: FilteredEvent[];
  durations: number[];
  /** Seat 0's view after the batch: the timeline snaps cards to it when the batch ends. */
  view: PlayerView;
  /** True for `tick` batches: they animate at once and never wait for `settle`. */
  immediate: boolean;
}
