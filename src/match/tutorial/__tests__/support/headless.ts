// A headless tutorial (spec 0013 AC-19): the real director, gate and runner on a fake clock, with
// a scripted human that performs each step's `do` inputs as soon as the step shows.

import type { AnalyticsEvent } from '@/services/analyticsEvents';
import { createCoachStore, type CoachStoreApi } from '@/stores/coachStore';
import { createMatchStore, type MatchStoreApi } from '@/stores/matchStore';

import { FakeScheduler } from '../../../__tests__/support/harness';
import type { FilteredEvent } from '../../../events';
import { createMatchRunner, type MatchErrorContext, type MatchRunner } from '../../../runner';
import type { DrillId } from '../../constants';
import {
  createDirector,
  type Director,
  type ProgressWriter,
  type TutorialEnd,
} from '../../director';
import type { Drill, StepInput } from '../../types';

export interface Headless {
  drills: readonly Drill[];
  sched: FakeScheduler;
  coach: CoachStoreApi;
  match: MatchStoreApi;
  director: Director;
  /** The current scene's gated runner. */
  runner: () => MatchRunner | null;
  reports: { error: Error; context: MatchErrorContext }[];
  crumbs: { message: string; data?: Record<string, unknown> }[];
  /** Analytics events from the director (spec 0017 AC-9). */
  tracked: AnalyticsEvent[];
  ends: TutorialEnd[];
  progress: string[];
  announced: string[];
  /** Steps shown, as `drill/scene/stepId`. */
  shownSteps: string[];
  stepsDone: number;
  /** `onFirstRunComplete` calls (spec 0015 AC-7). */
  firstRunCompletes: number;
  /** Every event of every scene, in order. */
  events: FilteredEvent[];
}

export function makeHeadless(
  drills: readonly Drill[],
  opts: { mode?: 'first' | 'replay'; screenReaderOn?: boolean } = {},
): Headless {
  const sched = new FakeScheduler();
  const coach = createCoachStore();
  const match = createMatchStore();
  let current: MatchRunner | null = null;
  const h: Omit<Headless, 'director'> & { director?: Director } = {
    drills,
    sched,
    coach,
    match,
    runner: () => current,
    reports: [],
    crumbs: [],
    tracked: [],
    ends: [],
    progress: [],
    announced: [],
    shownSteps: [],
    stepsDone: 0,
    firstRunCompletes: 0,
    events: [],
  };
  const progress: ProgressWriter = {
    startDrill: (id) => h.progress.push(`start:${id}`),
    finishDrill: (id) => h.progress.push(`finish:${id}`),
    skip: () => h.progress.push('skip'),
  };
  const mode = opts.mode ?? 'first';
  const director = createDirector({
    drills,
    mode,
    coach,
    matchStore: match,
    progress: mode === 'first' ? progress : null,
    makeRunner: (setup) => {
      const runner = createMatchRunner(setup, {
        clock: sched.clock,
        setTimer: sched.setTimer,
        clearTimer: sched.clearTimer,
        randomSeed: () => 1,
        store: match,
        report: (error, context) => h.reports.push({ error, context }),
        breadcrumb: (message, data) => h.crumbs.push({ message, data }),
        screenReaderOn: () => opts.screenReaderOn === true,
      });
      runner.subscribe((b) => h.events.push(...b.events));
      return runner;
    },
    setTimer: sched.setTimer,
    clearTimer: sched.clearTimer,
    onRunner: (runner) => {
      current = runner;
      // The screen starts the runner once its timeline subscribed.
      runner?.start();
    },
    onEnd: (end) => h.ends.push(end),
    announce: (text) => h.announced.push(text),
    breadcrumb: (message, data) => h.crumbs.push({ message, data }),
    track: (event) => h.tracked.push(event),
    onStepDone: () => {
      h.stepsDone += 1;
    },
    onFirstRunComplete: () => {
      h.firstRunCompletes += 1;
    },
  });
  h.director = director;
  return h as Headless;
}

/** Performs one input on the current gated runner, stamped now. */
export function perform(h: Headless, input: StepInput): void {
  const r = h.runner();
  const now = h.sched.now;
  if ('after' in input) return;
  if ('next' in input) h.director.next();
  else if (!r) return;
  else if ('tap' in input) r.tapCard(input.tap, now);
  else if ('chain' in input) r.playChain(input.chain, now);
  else if ('draw' in input) r.tapDraw(now);
  else if ('keep' in input) r.keep(now);
  else if ('color' in input) r.chooseColor(input.color, now);
  else if ('blitz' in input) r.tapBlitz(now);
  else if ('slam' in input) r.slam();
  else if ('fire' in input) r.firePower(input.fire ?? undefined, now);
}

/**
 * Plays from `drill` until the drill done card, the end, or `maxMs`. The scripted human waits
 * `reactMs` after a step shows, then performs its inputs (or nothing with `idle`).
 */
export function playDrill(
  h: Headless,
  drill: DrillId,
  opts: { reactMs?: number; maxMs?: number; idle?: (stepId: string) => boolean } = {},
): void {
  const react = opts.reactMs ?? 0;
  h.director.start(drill);
  const end = h.sched.now + (opts.maxMs ?? 120_000);
  let lastShown = '';
  let actAt: number | null = null;
  let pending: StepInput[] = [];
  /** Events seen when the step showed: an `after` input waits for a newer one. */
  let seen = 0;
  while (h.sched.now < end) {
    const c = h.coach.getState();
    if (c.panel === 'drillDone' || h.ends.length > 0) return;
    const key = `${c.drill}/${c.scene}/${c.stepId}/${h.runner() ? 'r' : '-'}`;
    if (c.panel === 'none' && c.stepId !== null && key !== lastShown) {
      lastShown = key;
      h.shownSteps.push(`${c.drill}/${c.scene}/${c.stepId}`);
      const steps = stepsNow(h);
      const step = steps?.find((s) => s.id === c.stepId);
      pending = step && !opts.idle?.(step.id) ? [...step.do] : [];
      actAt = h.sched.now + react;
      seen = h.events.length;
    }
    if (actAt !== null && h.sched.now >= actAt) {
      while (pending.length > 0) {
        const input = pending[0] as StepInput;
        if ('after' in input) {
          const i = h.events.slice(seen).findIndex((e) => e.type === input.after);
          if (i < 0) break;
          // React to the event as to a new step.
          seen += i + 1;
          pending.shift();
          actAt = h.sched.now + react;
          break;
        }
        perform(h, input);
        pending.shift();
      }
      if (pending.length === 0) actAt = null;
    }
    h.sched.advance(10);
  }
}

function stepsNow(h: Headless) {
  const c = h.coach.getState();
  return h.drills.find((d) => d.id === c.drill)?.scenes[c.scene]?.steps;
}
