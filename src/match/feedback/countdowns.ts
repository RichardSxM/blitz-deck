// Countdown ticks (spec 0012, AC-7): the shot clock's 3, 2, 1 on your turn and the bomb's 5 to 1
// while you hold it. They follow the store, not batches, because the settle that sets the
// bomb's `explodesAt` can publish no batch. Pure: the director arms timers from the result.

import type { PlayerView } from '@/engine';
import type { MatchClock } from '@/stores/matchStore';

import { activeLeft } from '../activeClock';
import { BOMB_DIGITS_MS, CLOCK_URGENT_MS } from '../budget';

export interface Countdown {
  id: 'clock.tick' | 'bomb.tick';
  /** Ms from now. */
  delayMs: number;
  /** Unique per deadline and second, so a re-arm never ticks the same second twice. */
  key: string;
}

function ticks(id: Countdown['id'], left: number, deadline: number, fromMs: number): Countdown[] {
  const out: Countdown[] = [];
  for (let s = Math.floor(fromMs / 1000); s >= 1; s--) {
    const delayMs = left - s * 1000;
    if (delayMs >= 0) out.push({ id, delayMs, key: `${id}:${deadline}:${s}` });
  }
  return out;
}

/**
 * The ticks still to come from `uiNowMs` (a UI thread time, as `activeLeft` takes). None before
 * `start()` (no clock), while paused, after the match, or with no deadline or no lit bomb.
 */
export function countdownsFor(
  view: PlayerView | null,
  clock: MatchClock | null,
  uiNowMs: number,
): Countdown[] {
  if (!view || !clock || clock.pausedAtMs !== null || view.phase !== 'playing') return [];
  const out: Countdown[] = [];
  const deadline = view.turn.deadline;
  if (view.current === view.seat && deadline !== null) {
    out.push(
      ...ticks('clock.tick', activeLeft(clock, uiNowMs, deadline), deadline, CLOCK_URGENT_MS),
    );
  }
  const bomb = view.bomb;
  if (bomb && bomb.holder === view.seat && bomb.explodesAt !== null) {
    out.push(
      ...ticks(
        'bomb.tick',
        activeLeft(clock, uiNowMs, bomb.explodesAt),
        bomb.explodesAt,
        BOMB_DIGITS_MS,
      ),
    );
  }
  return out;
}
