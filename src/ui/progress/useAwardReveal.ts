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

import { applyStep, finalState, revealSteps, startState, type RevealState } from './reveal';
import { awardAnnouncement } from './words';

function levelUpFeedback(): void {
  playCue('progress.levelUp');
  haptic('success');
}

export function useAwardReveal(award: AwardResult, lineCount: number): RevealState {
  const { reduced } = useMotion();
  const [state, setState] = useState<RevealState>(() =>
    reduced ? finalState(award, lineCount) : startState(),
  );

  useEffect(() => {
    // One award per mount: the result panel and the done card unmount between awards.
    announce(awardAnnouncement(award));
    if (reduced) {
      if (award.levelAfter > award.levelBefore) levelUpFeedback();
      return;
    }
    const timers = revealSteps(award, lineCount).map((step) =>
      setTimeout(() => {
        setState((s) => applyStep(s, step));
        if (step.kind === 'levelUp') levelUpFeedback();
      }, step.at),
    );
    return () => timers.forEach(clearTimeout);
  }, [award, lineCount, reduced]);

  return state;
}
