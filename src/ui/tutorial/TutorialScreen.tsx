/**
 * The tutorial screen (spec 0013): the real match table on the current scene's gated runner,
 * with Nova's bubble and the drill done card on top. The table remounts on each scene's fresh
 * runner (its `sceneKey`), so nothing from the last scene lingers.
 */
import type { MatchRunner } from '@/match/runner';
import type { Director } from '@/match/tutorial/director';
import { MatchScreen } from '@/ui/match/MatchScreen';

import { CoachBubble } from './CoachBubble';
import { DrillDoneCard } from './DrillDoneCard';

export function TutorialScreen({
  runner,
  sceneKey,
  director,
  onLeave,
}: {
  runner: MatchRunner;
  sceneKey: number;
  director: Director;
  onLeave: () => void;
}) {
  return (
    <MatchScreen key={sceneKey} runner={runner} onHome={onLeave} hideResult>
      <CoachBubble onNext={() => director.next()} />
      <DrillDoneCard onNext={() => director.next()} />
    </MatchScreen>
  );
}
