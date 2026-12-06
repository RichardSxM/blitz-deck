/**
 * The tutorial screen (spec 0013): the real match table on the current scene's gated runner,
 * with the tutorial layer over it: the dim layer and its cutout across the whole screen, then
 * Nova's bubble, Skip and the panels in a design space that mirrors the table's (same safe area,
 * same 390 × 844 box), so they line up with the table and are never dimmed. The table and the
 * dim layer remount on each scene's fresh runner (its `sceneKey`), so nothing lingers.
 */
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { MatchRunner } from '@/match/runner';
import type { Director } from '@/match/tutorial/director';
import { TABLE } from '@/render/table/layout';
import { useCoach } from '@/stores/coachStore';
import { MatchScreen } from '@/ui/match/MatchScreen';
import { useScale } from '@/ui/theme';

import { CoachBubble } from './CoachBubble';
import { DrillDoneCard } from './DrillDoneCard';
import { SkipConfirmPanel, SkipControl } from './SkipTutorial';
import { Spotlight } from './SpotlightLayer';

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
  const scale = useScale();
  const first = useCoach((s) => s.mode === 'first');
  // Pause's Skip tutorial opens the confirm (which holds the clock), then leaves the pause.
  const skipFromPause = () => {
    director.skip();
    runner.resume();
  };
  return (
    <View style={styles.root}>
      <MatchScreen
        key={sceneKey}
        runner={runner}
        onHome={onLeave}
        hideResult
        pauseVariant="tutorial"
        onSkipTutorial={first ? skipFromPause : undefined}
        onSkipDrill={() => director.skipDrill()}
      />
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none" testID="tutorial-layer">
        <Spotlight key={sceneKey} runner={runner} />
        <SafeAreaView style={styles.safe} pointerEvents="box-none">
          <View
            style={{ width: TABLE.width * scale, height: TABLE.height * scale }}
            pointerEvents="box-none"
          >
            <CoachBubble onNext={() => director.next()} />
            <SkipControl onSkip={() => director.skip()} />
            <SkipConfirmPanel
              onConfirm={() => director.confirmSkip()}
              onCancel={() => director.cancelSkip()}
            />
            <DrillDoneCard onNext={() => director.next()} />
          </View>
        </SafeAreaView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  safe: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
