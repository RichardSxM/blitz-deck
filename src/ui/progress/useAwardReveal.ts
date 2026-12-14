/**
 * Plays one award's reveal (spec 0015 AC-8, AC-9): steps the `revealSteps` timeline on JS timers,
 * fires `progress.levelUp` with the success haptic on each "Level N!", and makes the one screen
 * reader announcement. Under Reduce Motion it starts in the final state (no tick, no fill) and
 * still plays the level up cue once. Leaving the screen (Rematch, Home) unmounts the block,
 * which clears every pending beat, so nothing fires after it closes.
 */
import { useEffect, useState } from 'react';

import { playCue } from '@/services/audio';
import { haptic } from '@/services/haptics';
import { announce } from '@/services/screenReader';
import type { AwardResult } from '@/stores/profileStore';
import { useMotion } from '@/ui/theme';

import {
  appendedFinal,
  appendedStart,
  appendSteps,
  applyStep,
  bonusSplit,
  finalState,
  revealSteps,
  startState,
  type RevealState,
} from './reveal';
import { awardAnnouncement } from './words';

function levelUpFeedback(): void {
  playCue('progress.levelUp');
  haptic('success');
}

/**
 * `appended` (spec 0018 AC-6): the award already showed and the reward ad's bonus was added. The
 * reveal starts from the old award and plays only the bonus.
 */
export function useAwardReveal(
  award: AwardResult,
  lineCount: number,
  appended = false,
): RevealState {
  const { reduced } = useMotion();
  const split = appended ? bonusSplit(award) : null;
  const [state, setState] = useState<RevealState>(() => {
    if (split)
      return reduced ? appendedFinal(award, split, lineCount) : appendedStart(split, lineCount);
    return reduced ? finalState(award, lineCount) : startState();
  });

  useEffect(() => {
    // One award per mount: the result panel and the done card unmount between awards, and the
    // appended block is a new mount too.
    announce(awardAnnouncement(award));
    const from = appended ? bonusSplit(award) : null;
    const levelFrom = from ? from.levelFrom : award.levelBefore;
    if (reduced) {
      if (award.levelAfter > levelFrom) levelUpFeedback();
      return;
    }
    const steps = from ? appendSteps(award, from) : revealSteps(award, lineCount);
    const timers = steps.map((step) =>
      setTimeout(() => {
        setState((s) => applyStep(s, step));
        if (step.kind === 'levelUp') levelUpFeedback();
      }, step.at),
    );
    return () => timers.forEach(clearTimeout);
  }, [award, lineCount, reduced, appended]);

  return state;
}
