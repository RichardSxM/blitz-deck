// Test harness for the match runner: a manual wall clock, a timer queue, and a scripted human.

import type { CardId } from '@/engine';
import type { AnalyticsEvent } from '@/services/analyticsEvents';
import { createMatchStore, type MatchStoreApi } from '@/stores/matchStore';

import { nextFromMap } from '../../chainMap';
import type { EventBatch } from '../../events';
import {
  createMatchRunner,
  type MatchErrorContext,
  type MatchRunner,
  type MatchSetup,
  type RunnerProfile,
  type ShakeTarget,
} from '../../runner';
import type { CharacterPick } from '../../params';

interface Pending {
  id: number;
  at: number;
  fn: () => void;
}

/** A manual clock. Timers run in time order (ties in creation order) as time advances. */
export class FakeScheduler {
  now = 0;
  private seq = 0;
  private timers: Pending[] = [];
  /** When true, `clearTimer` does nothing: stale callbacks still fire (rematch race tests). */
  ignoreClears = false;

  clock = (): number => this.now;

  setTimer = (fn: () => void, ms: number): number => {
    const id = ++this.seq;
    this.timers.push({ id, at: this.now + Math.max(0, ms), fn });
    return id;
  };

  clearTimer = (handle: unknown): void => {
    if (this.ignoreClears) return;
    this.timers = this.timers.filter((t) => t.id !== handle);
  };

  pending(): number {
    return this.timers.length;
  }

  /** Advances the clock by `ms`, running every timer that comes due on the way. */
  advance(ms: number): void {
    const end = this.now + ms;
    for (;;) {
      const due = this.timers
        .filter((t) => t.at <= end)
        .sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!due) break;
      this.timers = this.timers.filter((t) => t !== due);
      this.now = Math.max(this.now, due.at);
      due.fn();
    }
    this.now = end;
  }

  /** A JS stall: time jumps by `ms`, then every due timer runs, in creation order. */
  stall(ms: number): void {
    this.now += ms;
    const due = this.timers.filter((t) => t.at <= this.now).sort((a, b) => a.id - b.id);
    this.timers = this.timers.filter((t) => t.at > this.now);
    for (const t of due) t.fn();
  }
}

export interface Harness {
  sched: FakeScheduler;
  store: MatchStoreApi;
  runner: MatchRunner;
  batches: EventBatch[];
  shakes: ShakeTarget[];
  reports: { error: Error; context: MatchErrorContext }[];
  crumbs: { message: string; data?: Record<string, unknown> }[];
}

export function makeHarness(
  setup: Partial<MatchSetup> = {},
  opts: {
    allowPeek?: boolean;
    seeds?: number[];
    screenReaderOn?: () => boolean;
    profile?: RunnerProfile;
    currentPick?: () => CharacterPick;
    track?: (event: AnalyticsEvent) => void;
    onMatchFinished?: () => void;
  } = {},
): Harness {
  const sched = new FakeScheduler();
  const store = createMatchStore();
  const seeds = [...(opts.seeds ?? [1001, 1002, 1003, 1004, 1005])];
  const reports: Harness['reports'] = [];
  const crumbs: Harness['crumbs'] = [];
  const runner = createMatchRunner(
    { seats: 4, mode: 'classic', difficulty: 'normal', ...setup },
    {
      clock: sched.clock,
      setTimer: sched.setTimer,
      clearTimer: sched.clearTimer,
      randomSeed: () => seeds.shift() ?? 7,
      store,
      report: (error, context) => reports.push({ error, context }),
      breadcrumb: (message, data) => crumbs.push({ message, data }),
      allowPeek: opts.allowPeek ?? false,
      ...(opts.screenReaderOn && { screenReaderOn: opts.screenReaderOn }),
      ...(opts.profile && { profile: opts.profile }),
      ...(opts.currentPick && { currentPick: opts.currentPick }),
      ...(opts.track && { track: opts.track }),
      ...(opts.onMatchFinished && { onMatchFinished: opts.onMatchFinished }),
    },
  );
  const batches: EventBatch[] = [];
  const shakes: ShakeTarget[] = [];
  runner.subscribe((b) => batches.push(b));
  runner.onShake((t) => shakes.push(t));
  return { sched, store, runner, batches, shakes, reports, crumbs };
}

/**
 * One scripted human decision, made at the current wall time: call a pending BLITZ!, pick a
 * Prism color, play the first playable card (arming BLITZ! first when `arm`), draw, or keep.
 */
export function humanStep(h: Harness, opts: { arm?: boolean; call?: boolean } = {}): boolean {
  const { view: v, hints, overlay, pendingPrism } = h.store.getState();
  const now = h.sched.now;
  if (!v || !hints || v.phase === 'over') return false;
  const call = opts.call ?? true;
  if (call && hints.canCallBlitz && v.blitzDeadlines.some((w) => w.seat === 0)) {
    h.runner.tapBlitz(now);
    return true;
  }
  if (v.current !== 0) return false;
  if (overlay === 'colorPicker' && pendingPrism !== null) {
    h.runner.chooseColor('a', now);
    return true;
  }
  if (v.turn.stage === 'awaitingSettle') return false;
  const card = hints.playable[0];
  if (card !== undefined) {
    if (opts.arm && v.hand.length === 2) h.runner.tapBlitz(now);
    h.runner.tapCard(card, now);
    return true;
  }
  if (hints.canDraw) {
    h.runner.tapDraw(now);
    return true;
  }
  if (hints.canKeep) {
    h.runner.keep(now);
    return true;
  }
  return false;
}

/** Plays (human every `stepMs`) until `done` or `maxMs` of wall time pass. */
export function playUntil(
  h: Harness,
  done: () => boolean,
  opts: { stepMs?: number; maxMs?: number; arm?: boolean; call?: boolean } = {},
): void {
  const stepMs = opts.stepMs ?? 100;
  const end = h.sched.now + (opts.maxMs ?? 40 * 60_000);
  while (!done() && h.sched.now < end) {
    h.sched.advance(stepMs);
    if (done()) return;
    humanStep(h, { arm: opts.arm ?? true, call: opts.call });
  }
}

/**
 * Like `humanStep`, but on your Blitz `choose` turn it first plays the longest chain it can
 * build greedily from the chain map (2 cards or more), so your meter fills (spec 0008 tests).
 */
export function chainStep(h: Harness): void {
  const { view: v, hints, chainMap } = h.store.getState();
  if (v && hints && chainMap && v.current === 0 && v.turn.stage === 'choose') {
    let best: CardId[] = [];
    for (const start of chainMap.starters) {
      const chain: CardId[] = [start];
      for (;;) {
        const next = nextFromMap(chainMap, chain, hints.playable)[0];
        if (next === undefined) break;
        chain.push(next);
      }
      if (chain.length > best.length) best = chain;
    }
    if (best.length >= 2) {
      h.runner.playChain(best, h.sched.now);
      return;
    }
  }
  humanStep(h, { arm: true });
}

/**
 * Plays with `chainStep` until your power can fire (true) or the match ends (false). With
 * Slam-In on it waits out an open slam window first, so the fire is not held (spec 0009).
 */
export function playToFullMeter(h: Harness, maxMs = 20 * 60_000): boolean {
  const end = h.sched.now + maxMs;
  while (h.sched.now < end) {
    h.sched.advance(100);
    const s = h.store.getState();
    if (s.hints?.canFirePower) {
      if (!s.view?.slamWindow) return true;
      continue;
    }
    if (s.view?.phase === 'over') return false;
    chainStep(h);
  }
  return false;
}
