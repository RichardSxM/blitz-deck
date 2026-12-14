// The one place the app creates a tutorial director (spec 0013, API surface): inside an effect,
// disposed in its cleanup, like `useMatchRunner`. It hands the screen the current scene's gated
// runner and a key that changes with every scene, so the table remounts on a fresh runner.

import { useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

import { track } from '@/services/analytics';
import { playCue } from '@/services/audio';
import { haptic } from '@/services/haptics';
import { randomSeed } from '@/services/random';
import { announce, screenReaderOn } from '@/services/screenReader';
import { addBreadcrumb, reportMatchError } from '@/services/sentry';
import { calibrateUiClock } from '@/services/uiClock';
import { isProduction } from '@/services/variant';
import { coachStore, type CoachMode } from '@/stores/coachStore';
import { matchStore } from '@/stores/matchStore';
import { profileStore } from '@/stores/profileStore';
import { tutorialStore } from '@/stores/tutorialStore';

import { createMatchRunner, type MatchRunner } from '../runner';
import type { DrillId } from './constants';
import { createDirector, type Director, type TutorialEnd } from './director';
import { DRILLS } from './drills';
import type { Step } from './types';

export interface TutorialHandle {
  runner: MatchRunner | null;
  /** Changes with every scene, so the screen remounts the table on the new runner. */
  key: number;
  director: Director | null;
}

/**
 * Spec 0013 AC-17: the step chime marks something you did. Nova's watch steps stay quiet, and
 * Next already plays its own press cue.
 */
export function isYourAction(step: Step): boolean {
  return step.goal !== 'next' && step.do.length > 0;
}

/**
 * Spec 0015 AC-7: the first run's 40 XP, once (`awardTutorial` is null when already rewarded).
 * The last done card renders the kept result from the coach store.
 */
export function rewardFirstRun(): void {
  coachStore.setState({ tutorialAward: profileStore.getState().awardTutorial() });
}

/**
 * Runs the tutorial from `drill` in `mode`. `onEnd` gets the ending once (the route navigates).
 * A drill missing from the content (an old saved `nextDrill`) starts at the first one.
 */
export function useTutorial(
  mode: CoachMode,
  drill: DrillId,
  onEnd: (end: TutorialEnd) => void,
): TutorialHandle {
  const [holder] = useState(() =>
    createStore<TutorialHandle>(() => ({ runner: null, key: 0, director: null })),
  );
  const endRef = useRef(onEnd);
  useEffect(() => {
    endRef.current = onEnd;
  }, [onEnd]);

  useEffect(() => {
    const { startDrill, finishDrill, skip } = tutorialStore.getState();
    const director = createDirector({
      drills: DRILLS,
      mode,
      coach: coachStore,
      matchStore,
      progress: mode === 'first' ? { startDrill, finishDrill, skip } : null,
      makeRunner: (setup) =>
        createMatchRunner(setup, {
          clock: () => performance.now(),
          setTimer: (fn, ms) => setTimeout(fn, ms),
          clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
          randomSeed,
          store: matchStore,
          report: (error, context) => reportMatchError(error, context),
          breadcrumb: (message, data) =>
            addBreadcrumb(message === 'script ran out' ? 'tutorial' : 'match', message, data),
          allowPeek: !isProduction,
          calibrateClock: calibrateUiClock,
          screenReaderOn,
        }),
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
      onRunner: (runner, key) => holder.setState({ runner, key }),
      onEnd: (end) => endRef.current(end),
      announce,
      breadcrumb: (message, data) => addBreadcrumb('tutorial', message, data),
      // Spec 0017 AC-9: the funnel. The scene runners above never get `track` (AC-8).
      track,
      onStepDone: (step) => {
        if (isYourAction(step)) {
          playCue('tutorial.step');
          haptic('light');
        }
      },
      onFirstRunComplete: rewardFirstRun,
    });
    holder.setState({ director });
    const start = DRILLS.some((d) => d.id === drill) ? drill : (DRILLS[0]?.id ?? 'basics');
    director.start(start);
    return () => {
      director.dispose();
      holder.setState({ runner: null, director: null });
    };
  }, [holder, mode, drill]);

  return useStore(holder);
}
