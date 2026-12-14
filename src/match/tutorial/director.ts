// The tutorial director (spec 0013 AC-5 to AC-7, AC-10, AC-12, AC-13, AC-18): runs one drill
// scene at a time on a fresh runner, walks its steps from the runner's batches, the gate's
// inputs and Next taps, holds the clock while a held step shows, and writes the coach store the
// bubble, spotlight and panels read. No rendering here, so the headless suite drives it as is.

import type { AnalyticsEvent, TutorialProps } from '@/services/analyticsEvents';
import type { CoachMode, CoachStoreApi } from '@/stores/coachStore';
import { initialCoachState } from '@/stores/coachStore';
import { initialMatchState, type MatchStoreApi } from '@/stores/matchStore';

import { sumDurations } from '../budget';
import type { EventBatch, FilteredEvent } from '../events';
import type { MatchRunner, MatchSetup, TimerHandle } from '../runner';
import {
  DEFAULT_NUDGE,
  drillDoneLine,
  FAIL_RESTART_MS,
  LAST_DRILL_DONE_LINE,
  type DrillId,
} from './constants';
import { gateRunner, type GateInput } from './gate';
import type { Allow, Drill, Goal, GoalMatch, InputGoal, Scene, Step } from './types';

export type TutorialEnd = 'finished' | 'skipped' | 'left' | 'replayDone';

export interface ProgressWriter {
  startDrill(id: DrillId): void;
  finishDrill(id: DrillId): void;
  skip(): void;
}

export interface DirectorDeps {
  drills: readonly Drill[];
  mode: CoachMode;
  coach: CoachStoreApi;
  matchStore: MatchStoreApi;
  /** First runs only: replays never write progress (AC-10). */
  progress: ProgressWriter | null;
  /** A runner for one scene. The screen starts it once its timeline has subscribed. */
  makeRunner(setup: MatchSetup): MatchRunner;
  setTimer(fn: () => void, ms: number): TimerHandle;
  clearTimer(handle: TimerHandle): void;
  /** Hands the screen the gated runner for the current scene (null when none), with a key. */
  onRunner(runner: MatchRunner | null, key: number): void;
  /** The tutorial ended: the route navigates. */
  onEnd(end: TutorialEnd): void;
  announce?(text: string): void;
  breadcrumb?(message: string, data: Record<string, unknown>): void;
  /** Spec 0017 AC-9: the tutorial funnel events, sent beside five of the breadcrumbs. */
  track?(event: AnalyticsEvent): void;
  /** A step's goal was met (the `tutorial.step` cue, AC-17). */
  onStepDone?(step: Step): void;
  /**
   * Spec 0015 AC-7: a first run finished its last drill. Called once, after that drill's
   * `finishDrill` and before its done card opens, so the card shows the reward at once. Replays
   * and skips never reach it.
   */
  onFirstRunComplete?(): void;
}

export interface Director {
  start(drill: DrillId): void;
  /** The bubble's Next, or the drill done card's Next. */
  next(): void;
  /** Opens the skip confirm (holding the clock). */
  skip(): void;
  confirmSkip(): void;
  cancelSkip(): void;
  /** Leave from the pause overlay. */
  leave(): void;
  /** The error panel's Skip this drill (AC-18). */
  skipDrill(): void;
  dispose(): void;
}

function isEventGoal(goal: Goal): goal is GoalMatch {
  return typeof goal === 'object' && 'type' in goal;
}

function matches(goal: GoalMatch, e: FilteredEvent): boolean {
  return e.type === goal.type && (goal.where?.(e) ?? true);
}

function inputMatches(want: InputGoal['input'], input: GateInput): boolean {
  return typeof want === 'string' ? want === input : (want as readonly string[]).includes(input);
}

export function createDirector(deps: DirectorDeps): Director {
  const { coach } = deps;
  let drill: Drill | null = null;
  let sceneIndex = 0;
  let stepIndex = 0;
  /** The step index now on screen (its line and allow), or -1 between steps. */
  let shown = -1;
  let entered = false;
  let raw: MatchRunner | null = null;
  let unsubscribe: (() => void) | null = null;
  let runnerKey = 0;
  let held = false;
  let displayTimer: TimerHandle | null = null;
  let failTimer: TimerHandle | null = null;
  /** The scene ended (its last step done): nothing else advances. */
  let sceneOver = false;
  let disposed = false;
  /** `onEnd` already ran: a second Next on the last done card, or a late leave, does nothing. */
  let ended = false;
  /** `onFirstRunComplete` already ran. */
  let completed = false;

  const scene = (): Scene | null => drill?.scenes[sceneIndex] ?? null;
  const step = (): Step | null => scene()?.steps[stepIndex] ?? null;

  function crumb(message: string): void {
    deps.breadcrumb?.(message, {
      drill: drill?.id ?? null,
      scene: sceneIndex,
      step: step()?.id ?? null,
      mode: deps.mode,
    });
  }

  type TutorialEventName = Extract<AnalyticsEvent, { props: TutorialProps }>['name'];

  /** Spec 0017 AC-9: the same drill, scene and mode the breadcrumbs carry. Never throws. */
  function tell(name: TutorialEventName): void {
    const props: TutorialProps = { drill: drill?.id ?? null, scene: sceneIndex, mode: deps.mode };
    try {
      deps.track?.({ name, props });
    } catch {
      // Analytics never breaks the tutorial.
    }
  }

  function setHold(on: boolean): void {
    if (on === held) return;
    held = on;
    raw?.hold(on);
  }

  function clearDisplay(): void {
    if (displayTimer !== null) deps.clearTimer(displayTimer);
    displayTimer = null;
  }

  function clearFail(): void {
    if (failTimer !== null) deps.clearTimer(failTimer);
    failTimer = null;
  }

  function teardownRunner(): void {
    unsubscribe?.();
    unsubscribe = null;
    raw?.dispose();
    raw = null;
    held = false;
  }

  // ---------------------------------------------------------------------------
  // Steps

  /** Makes step `i` current: its hold applies at once; its line shows later (`show`). */
  function enter(i: number): void {
    stepIndex = i;
    shown = -1;
    const s = step();
    if (!s) {
      sceneOver = true;
      setHold(true);
      return;
    }
    setHold(s.hold);
  }

  /** Puts the current step on screen, or ends the scene after its last step. */
  function show(): void {
    displayTimer = null;
    if (sceneOver) {
      endScene();
      return;
    }
    const s = step();
    if (!s) return;
    shown = stepIndex;
    const prev = coach.getState();
    coach.setState({
      step: stepIndex,
      stepId: s.id,
      line: s.line ?? prev.line,
      lineDim: s.line === null,
      target: s.target,
      aimTarget: s.aimTarget ?? null,
      showNext: s.goal === 'next',
      nudge: null,
    });
    if (s.line !== null) deps.announce?.(s.line);
  }

  /** Shows the current step after `ms` (a batch's animation budget), or now. */
  function showAfter(ms: number): void {
    clearDisplay();
    if (ms <= 0) show();
    else displayTimer = deps.setTimer(show, ms);
  }

  /** The current step's goal was met. */
  function complete(): void {
    const s = step();
    if (s) deps.onStepDone?.(s);
    enter(stepIndex + 1);
  }

  // ---------------------------------------------------------------------------
  // Runner batches

  function onBatch(batch: EventBatch): void {
    if (disposed || sceneOver || failTimer !== null) return;
    const sc = scene();
    if (!sc) return;
    let changed = false;
    if (!entered) {
      entered = true;
      enter(0);
      changed = true;
    }
    for (const e of batch.events) {
      if (sc.fail?.events.some((g) => matches(g, e))) {
        fail(sc.fail.line);
        return;
      }
      const s = step();
      // AC-16: on a screen reader a timed step holds, inside this listener, before any timer.
      if (s?.screenReaderHoldOn === e.type && deps.matchStore.getState().relaxedClock) {
        setHold(true);
      }
      if (s && isEventGoal(s.goal) && matches(s.goal, e)) {
        complete();
        changed = true;
        if (sceneOver) break;
      }
    }
    if (changed) showAfter(sumDurations(batch.durations));
  }

  function fail(line: string): void {
    clearDisplay();
    setHold(true);
    shown = -1;
    coach.setState({
      panel: 'fail',
      line,
      lineDim: false,
      target: null,
      aimTarget: null,
      showNext: false,
    });
    deps.announce?.(line);
    crumb('scene retry');
    tell('tutorial_scene_retried');
    failTimer = deps.setTimer(() => {
      failTimer = null;
      startScene();
    }, FAIL_RESTART_MS);
  }

  // ---------------------------------------------------------------------------
  // Gate

  function allow(): Allow | 'silent' {
    if (coach.getState().panel !== 'none' || sceneOver) return 'silent';
    const s = step();
    if (!s || shown !== stepIndex) return 'silent';
    return s.allow;
  }

  function passed(input: GateInput): void {
    const s = step();
    if (!s || sceneOver) return;
    // The input may already have completed this step through its own batch.
    if (shown !== stepIndex) return;
    // A held step, or a screen reader hold, lets go at the first passing input. Panels never
    // reach here (their inputs are silent), so this never drops a skip panel's hold.
    if (held) setHold(false);
    const goal = s.goal;
    if (typeof goal === 'object' && 'input' in goal && inputMatches(goal.input, input)) {
      complete();
      showAfter(0);
    }
  }

  function blocked(): void {
    const s = step();
    const nudge = s?.nudge ?? DEFAULT_NUDGE;
    const { nudgeKey } = coach.getState();
    coach.setState({ nudge, nudgeKey: nudgeKey + 1 });
    deps.announce?.(nudge);
  }

  // ---------------------------------------------------------------------------
  // Scenes and drills

  function startScene(): void {
    clearDisplay();
    clearFail();
    teardownRunner();
    const sc = scene();
    if (!sc) return;
    deps.matchStore.setState(initialMatchState, true);
    stepIndex = 0;
    shown = -1;
    entered = false;
    sceneOver = false;
    coach.setState({
      scene: sceneIndex,
      step: 0,
      stepId: null,
      target: null,
      aimTarget: null,
      showNext: false,
      panel: 'none',
      nudge: null,
    });
    const setup: MatchSetup = {
      seats: sc.seats,
      mode: 'blitz',
      difficulty: 'easy',
      seed: sc.seed,
      lineup: [...sc.lineup],
      characters: [...sc.characters],
      drill: sc.setup,
    };
    const runner = deps.makeRunner(setup);
    raw = runner;
    // Subscribe before the screen gets the runner: a hold started in `onBatch` then lands before
    // the feedback director sees the same batch, so that batch's cues are scheduled after the
    // hold's clear and still play (spec 0013 AC-17). Keep this order.
    unsubscribe = runner.subscribe(onBatch);
    const gated = gateRunner(runner, { allow, passed, blocked });
    runnerKey += 1;
    deps.onRunner(gated, runnerKey);
  }

  function endScene(): void {
    const d = drill;
    if (!d) return;
    if (sceneIndex + 1 < d.scenes.length) {
      sceneIndex += 1;
      startScene();
      return;
    }
    endDrill();
  }

  function nextDrillOf(id: DrillId): Drill | null {
    const i = deps.drills.findIndex((d) => d.id === id);
    return deps.drills[i + 1] ?? null;
  }

  function endDrill(): void {
    const d = drill;
    if (!d) return;
    setHold(true);
    crumb('drill finish');
    tell('tutorial_drill_finished');
    if (deps.mode === 'replay') {
      deps.onEnd('replayDone');
      return;
    }
    deps.progress?.finishDrill(d.id);
    const next = nextDrillOf(d.id);
    if (next === null && deps.mode === 'first' && !completed) {
      completed = true;
      deps.onFirstRunComplete?.();
    }
    coach.setState({
      panel: 'drillDone',
      target: null,
      aimTarget: null,
      showNext: false,
      nudge: null,
      lastDrill: next === null,
      doneLine: next === null ? LAST_DRILL_DONE_LINE : drillDoneLine(next.name),
    });
    deps.announce?.(coach.getState().doneLine ?? '');
  }

  function startDrill(id: DrillId): void {
    const d = deps.drills.find((x) => x.id === id);
    if (!d) throw new Error(`tutorial: unknown drill ${id}`);
    drill = d;
    sceneIndex = 0;
    coach.setState({ drill: id, line: null, lineDim: false, doneLine: null, lastDrill: false });
    deps.progress?.startDrill(id);
    crumb('drill start');
    tell('tutorial_drill_started');
    startScene();
  }

  function finish(end: TutorialEnd): void {
    if (ended) return;
    ended = true;
    clearDisplay();
    clearFail();
    teardownRunner();
    deps.onRunner(null, runnerKey);
    deps.onEnd(end);
  }

  /** The hold a step wants once no panel covers it. */
  function stepHold(): boolean {
    const s = step();
    return !sceneOver && s !== null && s.hold;
  }

  return {
    start(id) {
      ended = false;
      coach.setState({ ...initialCoachState, mode: deps.mode }, true);
      startDrill(id);
    },

    next() {
      const panel = coach.getState().panel;
      if (panel === 'drillDone') {
        const d = drill;
        if (!d) return;
        const following = nextDrillOf(d.id);
        if (coach.getState().lastDrill || following === null) finish('finished');
        else startDrill(following.id);
        return;
      }
      if (panel !== 'none' || sceneOver) return;
      const s = step();
      if (!s || shown !== stepIndex || s.goal !== 'next') return;
      complete();
      showAfter(0);
    },

    skip() {
      if (deps.mode !== 'first' || coach.getState().panel !== 'none') return;
      setHold(true);
      coach.setState({ panel: 'skipConfirm' });
    },

    confirmSkip() {
      if (coach.getState().panel !== 'skipConfirm') return;
      deps.progress?.skip();
      crumb('skip');
      tell('tutorial_skipped');
      finish('skipped');
    },

    cancelSkip() {
      if (coach.getState().panel !== 'skipConfirm') return;
      coach.setState({ panel: 'none' });
      setHold(stepHold());
    },

    leave() {
      crumb('leave');
      tell('tutorial_left');
      finish('left');
    },

    skipDrill() {
      const d = drill;
      if (!d) return;
      crumb('drill skipped after an error');
      clearDisplay();
      sceneOver = true;
      endDrill();
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      clearDisplay();
      clearFail();
      teardownRunner();
    },
  };
}
