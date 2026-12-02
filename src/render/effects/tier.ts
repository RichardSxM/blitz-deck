/**
 * The effects tier and `JankMonitor` (AC-10).
 *
 * The tier starts at `high`. When more than 10% of frames are janky in each of 3 consecutive
 * 120 frame windows, it drops to `low` for the rest of the session (never persisted) and a
 * Sentry breadcrumb records it. Tiers trim only particles, shimmer and shake, never card glow.
 *
 * Counting (spec 0003, JankMonitor row), for each frame gap `dt`:
 *  - over `ignoreGapMs` (backgrounding): ignored entirely;
 *  - else it covers `max(1, round(dt / frameMs))` frames, of which `round(dt / frameMs) - 1`
 *    were dropped, plus the frame itself when `dt > jankMs`.
 */
import { useEffect } from 'react';
import { useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { addBreadcrumb } from '@/services/sentry';
import { createStore, jank, useStore, type EffectsTier } from '@/ui/theme';

export const effectsTier = createStore<EffectsTier>('high');

export function useEffectsTier(): EffectsTier {
  return useStore(effectsTier);
}

/** Drops the tier to `low` for the session. Only the first drop leaves a breadcrumb. */
export function downgradeTier(reason: { badWindows: number; lastJankPct: number }): void {
  if (effectsTier.get() === 'low') return;
  effectsTier.set('low');
  addBreadcrumb('perf', 'effects tier dropped to low', reason);
}

export interface JankState {
  /** Frames and janky frames in the current window. */
  frames: number;
  janky: number;
  /** Consecutive bad windows so far. */
  badStreak: number;
  /** Totals since the last reset (for the gallery's 30 second readout). */
  totalFrames: number;
  totalJanky: number;
  totalMs: number;
  /** Janky share of the last finished window, in percent. */
  lastJankPct: number;
  downgraded: boolean;
}

export type JankEvent = 'none' | 'window' | 'downgrade';

export function createJankState(): JankState {
  return {
    frames: 0,
    janky: 0,
    badStreak: 0,
    totalFrames: 0,
    totalJanky: 0,
    totalMs: 0,
    lastJankPct: 0,
    downgraded: false,
  };
}

/** Folds one frame gap into the state (mutates it). Returns what happened. */
export function stepJank(state: JankState, dt: number): JankEvent {
  'worklet';
  if (dt <= 0 || dt > jank.ignoreGapMs) return 'none';
  const covered = Math.round(dt / jank.frameMs);
  const frames = Math.max(1, covered);
  const janky = Math.min(frames, Math.max(0, covered - 1) + (dt > jank.jankMs ? 1 : 0));
  state.frames += frames;
  state.janky += janky;
  state.totalFrames += frames;
  state.totalJanky += janky;
  state.totalMs += dt;
  if (state.frames < jank.window) return 'none';

  const ratio = state.janky / state.frames;
  state.lastJankPct = Math.round(ratio * 1000) / 10;
  state.badStreak = ratio > jank.badRatio ? state.badStreak + 1 : 0;
  state.frames = 0;
  state.janky = 0;
  if (state.badStreak >= jank.badWindows && !state.downgraded) {
    state.downgraded = true;
    return 'downgrade';
  }
  return 'window';
}

export interface JankStats {
  /** Janky share of the last 120 frame window, in percent. */
  windowJankPct: number;
  /** Janky share since the last reset, in percent. */
  totalJankPct: number;
  /** Seconds measured since the last reset. */
  totalSeconds: number;
  fps: number;
}

export function statsOf(state: JankState): JankStats {
  'worklet';
  const seconds = state.totalMs / 1000;
  return {
    windowJankPct: state.lastJankPct,
    totalJankPct:
      state.totalFrames > 0 ? Math.round((state.totalJanky / state.totalFrames) * 1000) / 10 : 0,
    totalSeconds: Math.round(seconds * 10) / 10,
    fps: seconds > 0 ? Math.round(state.totalFrames / seconds) : 0,
  };
}

/**
 * Watches frame times on the UI thread and drops the tier when the game cannot keep up.
 * Mounted by the Design Gallery now and by #5's match screen later. Renders nothing.
 * `onStats` (gallery only) gets a summary once per 120 frame window, never per frame.
 * Changing `resetKey` restarts the totals.
 */
export function JankMonitor({
  onStats,
  resetKey = 0,
}: {
  onStats?: (stats: JankStats) => void;
  resetKey?: number;
}) {
  const state = useSharedValue<JankState>(createJankState());
  const lastStamp = useSharedValue(-1);

  useEffect(() => {
    state.set(createJankState());
    lastStamp.set(-1);
  }, [resetKey, state, lastStamp]);

  useFrameCallback((frame) => {
    'worklet';
    // Count each display frame once, keyed by its own timestamp (the spike saw repeats in Expo Go).
    const stamp = frame.timestamp;
    const last = lastStamp.get();
    if (stamp <= last) return;
    lastStamp.set(stamp);
    if (last < 0) return;

    const s: JankState = { ...state.get() };
    const event = stepJank(s, stamp - last);
    state.set(s);
    if (event === 'none') return;
    if (event === 'downgrade') {
      scheduleOnRN(downgradeTier, { badWindows: s.badStreak, lastJankPct: s.lastJankPct });
    }
    if (onStats) scheduleOnRN(onStats, statsOf(s));
  });

  return null;
}
