// The presentation budget (spec 0004, Presentation budget): how long each event animates,
// so the runner knows when to send `settle`. Snappy starting values, tuned on device.

import type { EngineEventType } from '@/engine';

import type { FilteredEvent } from './events';

/** A batch that sums over this is scaled down to fit. */
export const BATCH_CAP_MS = 2000;
/** Wall time the deadline timer waits past a deadline, so a tap stamped before it lands first. */
export const INPUT_GRACE_MS = 80;
/** First `cardDrawn` (reason `draw` or `blitzPenalty`) in a batch, then each one after it. */
export const DRAW_FIRST_MS = 240;
export const DRAW_MORE_MS = 120;
/** Per card drawn by `penaltyTaken`; its own `cardDrawn` events fly in that time and cost 0. */
export const PENALTY_PER_CARD_MS = 120;
/**
 * A chain's cards leave one after another this far apart (spec 0007, AC-10), so `cardsPlayed`
 * of `n` cards budgets `360 + 90 × (n − 1)`. The timeline staggers its flights by the same value.
 */
export const CHAIN_STAGGER_MS = 90;

export const BUDGET: Partial<Record<EngineEventType, number>> = {
  dealt: 1200,
  startCardFlipped: 300,
  cardsPlayed: 360,
  colorChosen: 200,
  turnSkipped: 300,
  directionReversed: 300,
  penaltyStacked: 200,
  drawSkipped: 200,
  pileReshuffled: 500,
  blitzCalled: 400,
  turnStarted: 240,
  matchOver: 1500,
  // Spec 0008 AC-14: the cut in banner (500) then the power's effect (500); a bounce's slide.
  powerFired: 1000,
  penaltyBounced: 600,
  // Spec 0009: the SLAM! beat; a dropped held move's card dropping back. The window's own
  // events and a held move cost nothing: the ring and the queued look run beside play.
  slamWon: 600,
  heldMoveRejected: 300,
  slamWindowOpened: 0,
  slamWindowClosed: 0,
  moveHeld: 0,
  // Spec 0010 AC-6: the "Time's up!" beat; the draw or the taken stack then uses its own budget.
  timeout: 400,
  // Spec 0011 AC-6: the "Bomb lit!" beat runs before the fuse starts (the lighting play's settle
  // sets `explodesAt`). A pass adds no beat, and a blast tick runs beside play.
  bombLit: 500,
  bombPassed: 0,
  bombExploded: 0,
};

/** Spec 0010 AC-11: the clock turns urgent (warn color, pulse, 3 2 1) at or under this. */
export const CLOCK_URGENT_MS = 3000;
/** Spec 0010 AC-7: the relaxed clock a screen reader user gets in Blitz, fixed for the match. */
export const RELAXED_TURN_MS = 15_000;
export const RELAXED_DRAW_MS = 8000;

/** Spec 0011 AC-11: the bomb token shows its 5 to 1 digits at or under this. */
export const BOMB_DIGITS_MS = 5000;
/** Spec 0011 AC-8: the relaxed fuse a screen reader user gets in Blitz, fixed for the match. */
export const RELAXED_FUSE_MIN_MS = 30_000;
export const RELAXED_FUSE_MAX_MS = 50_000;

/**
 * Spec 0009 AC-6: no human slam claim is faster than this after the window opens, so a tap on a
 * card still landing never beats a bot's held move and never shows "0 ms".
 */
export const SLAM_FLOOR_MS = 150;
/** Spec 0009 AC-7, AC-14: how long after a close a tap on your twin still counts as too slow. */
export const LATE_TAP_MS = 900;

/** The uncompressed budget of a `cardsPlayed` of `count` cards. */
export function cardsPlayedMs(count: number): number {
  return (BUDGET.cardsPlayed ?? 0) + CHAIN_STAGGER_MS * Math.max(0, count - 1);
}

/** Delay from `matchOver` to the result panel: its own budget. */
export const RESULT_DELAY_MS = BUDGET.matchOver ?? 1500;

/** Each event's duration in order, compressed so the batch never sums over `BATCH_CAP_MS`. */
export function batchDurations(events: readonly FilteredEvent[]): number[] {
  let drawsSeen = 0;
  const raw = events.map((e) => {
    if (e.type === 'cardDrawn') {
      if (e.reason === 'penalty') return 0;
      drawsSeen += 1;
      return drawsSeen === 1 ? DRAW_FIRST_MS : DRAW_MORE_MS;
    }
    if (e.type === 'penaltyTaken') return PENALTY_PER_CARD_MS * e.drawn;
    if (e.type === 'cardsPlayed') return cardsPlayedMs(e.cards.length);
    return BUDGET[e.type] ?? 0;
  });
  const total = raw.reduce((sum, ms) => sum + ms, 0);
  if (total <= BATCH_CAP_MS) return raw;
  const scale = BATCH_CAP_MS / total;
  return raw.map((ms) => ms * scale);
}

export function sumDurations(durations: readonly number[]): number {
  return durations.reduce((sum, ms) => sum + ms, 0);
}
