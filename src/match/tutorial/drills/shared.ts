// Small builders the twist drills share (spec 0013 AC-5).

import type { ScriptedTurn } from '@/bots/scripted';
import type { CardId, EngineEventType, Seat } from '@/engine';

import type { FilteredEvent } from '../../events';
import type { Step } from '../types';

/** A watch step: no new line, no target, no input, done when `where` matches a `type` event. */
export function watch(
  id: string,
  type: EngineEventType,
  where: (e: FilteredEvent) => boolean,
): Step {
  return { id, line: null, target: null, allow: {}, goal: { type, where }, hold: false, do: [] };
}

/** A held line read at your own pace, released by Next. */
export function say(id: string, line: string, target: string | null = null): Step {
  return { id, line, target, allow: {}, goal: 'next', hold: true, do: [{ next: true }] };
}

/** A predicate for an event at `seat` (events that carry a `seat`). */
export const bySeat =
  (seat: Seat) =>
  (e: FilteredEvent): boolean =>
    'seat' in e && e.seat === seat;

/** One box around these hand cards. */
export const handCards = (ids: readonly CardId[]): string => `hand-cards:${ids.join(',')}`;

/**
 * Trailing waits for a scripted seat: a bot is asked for a move as each of its turns starts,
 * even one that starts as the scene ends, so a script never runs out.
 */
export const WAITS: ScriptedTurn[] = [{ wait: true }, { wait: true }, { wait: true }];
