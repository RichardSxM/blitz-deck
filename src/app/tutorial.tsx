import { router, useLocalSearchParams, type ErrorBoundaryProps } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { FIRST_MATCH, type DrillId } from '@/match/tutorial/constants';
import type { TutorialEnd } from '@/match/tutorial/director';
import { DRILLS } from '@/match/tutorial/drills';
import { useTutorial } from '@/match/tutorial/useTutorial';
import type { CoachMode } from '@/stores/coachStore';
import { setupStore } from '@/stores/setupStore';
import { firstRunDrill, tutorialStore } from '@/stores/tutorialStore';
import { MatchCrashScreen } from '@/ui/match/ErrorPanel';
import { goHome } from '@/ui/navigation';
import { EquippedTableProvider } from '@/ui/progress/EquippedLook';
import { DrillList } from '@/ui/tutorial/DrillList';
import { TutorialScreen } from '@/ui/tutorial/TutorialScreen';
import { useMusicScene } from '@/ui/useMusicScene';

/**
 * Spec 0013 AC-12: the first run ends in a real Blitz match against 2 Easy bots. The setup
 * store keeps your character; the match replaces the tutorial, so leaving it goes Home.
 */
function startFirstMatch() {
  const { rivals, mode, difficulty } = FIRST_MATCH;
  setupStore.setState({ mode, rivals, difficulty });
  router.replace({
    pathname: '/match',
    params: {
      seats: String(rivals + 1),
      difficulty,
      mode,
      character: setupStore.getState().character,
    },
  });
}

const ROWS = DRILLS.map(({ id, name }) => ({ id, name }));

/**
 * `/tutorial` (spec 0013): the first run from the saved drill, or the drill list with
 * `?replay=1` or once the tutorial is done (AC-15). Swipe back is off in `_layout.tsx`, like
 * the match.
 */
export default function TutorialRoute() {
  // Spec 0013 AC-17: the match loop.
  useMusicScene('match');
  const { replay } = useLocalSearchParams<{ replay?: string }>();
  // Decided once: the director writes progress as drills finish, which must not swap screens.
  const [list] = useState(() => replay === '1' || tutorialStore.getState().status === 'done');
  return list ? <ReplayList /> : <FirstRun />;
}

function FirstRun() {
  const [drill] = useState(() => firstRunDrill(tutorialStore.getState()));
  const onEnd = useCallback((end: TutorialEnd) => {
    if (end === 'finished' || end === 'skipped') startFirstMatch();
    else goHome();
  }, []);
  return <Drill mode="first" drill={drill} onEnd={onEnd} />;
}

/** A replay plays one drill alone, then returns here; it never writes progress (AC-10). */
function ReplayList() {
  const [picked, setPicked] = useState<DrillId | null>(null);
  const back = useCallback(() => setPicked(null), []);
  if (picked === null) return <DrillList drills={ROWS} onPick={setPicked} onDone={goHome} />;
  return <Drill key={picked} mode="replay" drill={picked} onEnd={back} />;
}

function Drill({
  mode,
  drill,
  onEnd,
}: {
  mode: CoachMode;
  drill: DrillId;
  onEnd: (end: TutorialEnd) => void;
}) {
  const { runner, key, director } = useTutorial(mode, drill, onEnd);
  if (!runner || !director) return null;
  return (
    <View style={styles.root} testID="tutorial-screen">
      {/* Spec 0015 AC-14: the drills play on your equipped table. */}
      <EquippedTableProvider>
        <TutorialScreen
          runner={runner}
          sceneKey={key}
          director={director}
          onLeave={() => director.leave()}
        />
      </EquippedTableProvider>
    </View>
  );
}

/** A render crash shows the same glitch panel as the match (spec 0004, AC-14). */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return <MatchCrashScreen error={error} onNewMatch={() => void retry()} onHome={goHome} />;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
