/**
 * The moment a match ends (spec 0004, AC-13), before the result panel rises. A win throws a
 * particle burst from the discard and shows a large "YOU WIN" (announced). A loss dims the table,
 * and the winner's chip glows above the dim (`Opponents` lifts it with `END_Z.winner`). Both wait
 * for the last card to land. The runner opens the result panel about 1.5 s after `matchOver`,
 * which unmounts all of this.
 */
import { useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { BUDGET } from '@/match/budget';
import { useEffects } from '@/render/effects/effects';
import { WinBurst } from '@/render/effects/WinBurst';
import { END_Z, PILES, TABLE } from '@/render/table/layout';
import { useMatchStore, type ResultSummary } from '@/stores/matchStore';
import { GameText } from '@/ui/GameText';
import { animateTo, color, names, useMotion, useScale, useTheme } from '@/ui/theme';

/** Wait for the winning card's flight to land before celebrating. */
const LAND_MS = BUDGET.cardsPlayed ?? 360;

export type EndMoment = 'win' | 'loss' | null;

/** Which end moment shows: only after `matchOver` and before the result panel opens. */
export function useEndMoment(): EndMoment {
  return useMatchStore((s) => {
    if (s.status !== 'over' || s.overlay === 'result' || !s.result) return null;
    return s.result.youWon ? 'win' : 'loss';
  });
}

function YouWin() {
  const scale = useScale();
  const motion = useMotion();
  const fx = useEffects();
  const grow = useSharedValue(motion.reduced ? 1 : 0.6);
  const fade = useSharedValue(0);

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(names.banner.youWin);
    fade.set(withTiming(1, motion.timing('quick')));
    grow.set(animateTo(1, motion.spring('bouncy')));
  }, [motion, grow, fade]);

  const style = useAnimatedStyle(() => ({
    opacity: fade.get(),
    transform: [{ scale: grow.get() }],
  }));

  return (
    <>
      <WinBurst
        budget={fx.particleBudget}
        x={PILES.discard.x * scale}
        y={PILES.discard.y * scale}
        scale={scale}
      />
      <Animated.View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        testID="you-win"
        style={[styles.banner, { top: 230 * scale, width: TABLE.width * scale }, style]}
      >
        <GameText
          variant="hero"
          align="center"
          numberOfLines={1}
          color={color.ui.success}
          glow={{ color: color.ui.success, radius: 14 }}
        >
          {names.banner.youWin}
        </GameText>
      </Animated.View>
    </>
  );
}

function LossDim() {
  const theme = useTheme();
  const motion = useMotion();
  const fade = useSharedValue(0);

  useEffect(() => {
    fade.set(withTiming(1, motion.timing('slow')));
  }, [motion, fade]);

  const style = useAnimatedStyle(() => ({ opacity: fade.get() }));
  return (
    <Animated.View
      pointerEvents="none"
      testID="loss-dim"
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: theme.table.vignette, zIndex: END_Z.dim },
        style,
      ]}
    />
  );
}

export function MatchEnd() {
  const moment = useEndMoment();
  const result = useMatchStore((s) => s.result);
  // Which match's last card has landed: a rematch brings a new result, so it never shows early.
  const [landedFor, setLandedFor] = useState<ResultSummary | null>(null);

  useEffect(() => {
    if (moment === null || result === null) return;
    const timer = setTimeout(() => setLandedFor(result), LAND_MS);
    return () => clearTimeout(timer);
  }, [moment, result]);

  if (moment === null || result === null || landedFor !== result) return null;
  return moment === 'win' ? <YouWin /> : <LossDim />;
}

const styles = StyleSheet.create({
  banner: { position: 'absolute', left: 0, alignItems: 'center' },
});
