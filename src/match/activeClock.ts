// Active match time on the UI thread (spec 0010 AC-9): the one helper the slam ring, the chip
// clock ring, the hand bar and the feedback countdowns read, so they can never disagree. Pure
// worklets, so they run on either thread and freeze while the runner's clock is paused. It lives
// in `match/` so the feedback director can use it (spec 0012 AC-7); `render/` re-exports it.

import type { MatchClock } from '@/stores/matchStore';

/** Active match time at a UI thread time: frozen at the pause while paused. */
export function activeNowMs(clock: MatchClock, uiNowMs: number): number {
  'worklet';
  const wall = clock.pausedAtMs ?? uiNowMs + clock.offsetMs;
  return wall - clock.originMs - clock.pausedTotalMs;
}

/** Active ms left until `deadline` at a UI thread time, never below 0. */
export function activeLeft(clock: MatchClock, uiNowMs: number, deadline: number): number {
  'worklet';
  return Math.max(0, deadline - activeNowMs(clock, uiNowMs));
}

/** The share of `span` left before `deadline`: 1 at `deadline − span`, 0 at `deadline`. */
export function fractionLeft(
  clock: MatchClock,
  uiNowMs: number,
  deadline: number,
  span: number,
): number {
  'worklet';
  return Math.min(1, activeLeft(clock, uiNowMs, deadline) / Math.max(1, span));
}
