import { router, type ErrorBoundaryProps } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { FIRST_MATCH } from '@/match/tutorial/constants';
import type { TutorialEnd } from '@/match/tutorial/director';
import { useTutorial } from '@/match/tutorial/useTutorial';
import { setupStore } from '@/stores/setupStore';
import { firstRunDrill, tutorialStore } from '@/stores/tutorialStore';
import { MatchCrashScreen } from '@/ui/match/ErrorPanel';
import { TutorialScreen } from '@/ui/tutorial/TutorialScreen';
import { useMusicScene } from '@/ui/useMusicScene';

function goHome() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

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

/**
 * `/tutorial` (spec 0013): the first run, from the saved drill. Swipe back is off in
 * `_layout.tsx`, like the match.
 */
export default function TutorialRoute() {
  // Spec 0013 AC-17: the match loop.
  useMusicScene('match');
  // Read once: the director writes progress as drills finish, which must not restart it.
  const [drill] = useState(() => firstRunDrill(tutorialStore.getState()));

  const onEnd = useCallback((end: TutorialEnd) => {
    if (end === 'finished' || end === 'skipped') startFirstMatch();
    else goHome();
  }, []);

  const { runner, key, director } = useTutorial('first', drill, onEnd);
  if (!runner || !director) return null;
  return (
    <View style={styles.root} testID="tutorial-screen">
      <TutorialScreen
        runner={runner}
        sceneKey={key}
        director={director}
        onLeave={() => director.leave()}
      />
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
