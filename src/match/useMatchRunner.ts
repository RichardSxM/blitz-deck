// The one place the app creates a match runner (spec 0004, API surface): inside an effect,
// never during render, and disposed in the effect's cleanup.

import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

import { noteMatchFinished } from '@/services/ads';
import { track } from '@/services/analytics';
import { randomSeed } from '@/services/random';
import { screenReaderOn } from '@/services/screenReader';
import { addBreadcrumb, reportMatchError } from '@/services/sentry';
import { calibrateUiClock } from '@/services/uiClock';
import { isProduction } from '@/services/variant';
import { initialMatchState, matchStore } from '@/stores/matchStore';
import { profileStore } from '@/stores/profileStore';
import { setupStore } from '@/stores/setupStore';

import type { Difficulty } from '@/bots/types';

import type { CharacterPick, MatchMode } from './params';
import { createMatchRunner, type MatchRunner, type MatchSetup } from './runner';

/**
 * Creates and disposes the runner for one `/match` screen. The screen calls `start()` once its
 * timeline has subscribed, so the deal batch is never missed. Returns null until the runner
 * exists, and clears the store first, so the screen never paints the previous match.
 */
export function useMatchRunner(
  seats: MatchSetup['seats'],
  difficulty: Difficulty,
  mode: MatchMode,
  seed?: number,
  character: CharacterPick = 'random',
): MatchRunner | null {
  // The effect publishes the runner through a tiny external store, not React state.
  const [holder] = useState(() =>
    createStore<{ runner: MatchRunner | null }>(() => ({ runner: null })),
  );

  useEffect(() => {
    matchStore.setState(initialMatchState, true);
    const setup: MatchSetup = { seats, mode, difficulty, character };
    if (seed !== undefined) setup.seed = seed;
    const created = createMatchRunner(setup, {
      clock: () => performance.now(),
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
      randomSeed,
      store: matchStore,
      report: (error, context) => reportMatchError(error, context),
      breadcrumb: (message, data) => addBreadcrumb('match', message, data),
      // Spec 0017 AC-8: match_started and match_ended (the tutorial never passes it).
      track,
      // Spec 0018 AC-5: finished matches count toward the next between match ad.
      onMatchFinished: noteMatchFinished,
      allowPeek: !isProduction,
      calibrateClock: calibrateUiClock,
      screenReaderOn,
      // Spec 0015 AC-3, AC-13: the owned pool at each session start and the award at matchOver.
      profile: {
        owned: () => profileStore.getState().owned,
        awardMatch: (input) => profileStore.getState().awardMatch(input),
      },
      // Spec 0015 AC-8: an unlock card's Use plays from the very next Rematch.
      currentPick: () => setupStore.getState().character,
    });
    holder.setState({ runner: created });
    return () => {
      created.dispose();
      holder.setState({ runner: null });
    };
  }, [holder, seats, difficulty, mode, seed, character]);

  return useStore(holder, (s) => s.runner);
}
