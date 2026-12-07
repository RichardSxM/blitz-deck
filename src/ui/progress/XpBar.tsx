/**
 * The XP bar (spec 0015 AC-8, AC-11): a thin tube filled to your progress inside the level,
 * with "Level L" on the left and "N XP to level L + 1" on the right. Given a `fill` (the result
 * reveal), it animates that fill on the UI thread and, when the fill reaches the next level,
 * bursts (a glow flash and a small swell). The screen reader always gets the settled value of
 * `xp`, never a frame of the motion.
 */
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { progressOf, xpToReach } from '@/match/progression';
import { GameText } from '@/ui/GameText';
import { color, radius, space, useScale } from '@/ui/theme';

import { REVEAL_MS, type BarFill } from './reveal';
import { levelLabel, toNextLabel, toNextIn } from './words';

const HEIGHT = 8;
const FILL = color.card.b.base;
const BURST_IN_MS = 120;

/** Share of `level` that `xp` covers, 0 to 1. */
function shareIn(level: number, xp: number): number {
  const start = xpToReach(level);
  const needed = xpToReach(level + 1) - start;
  return needed > 0 ? Math.min(1, Math.max(0, (xp - start) / needed)) : 0;
}

export function XpBar({
  xp,
  fill,
  fillKey = 0,
  testID = 'xp-bar',
}: {
  /** The settled total: what the screen reader hears, and the bar when there is no `fill`. */
  xp: number;
  /** The fill to play now (the result reveal); absent, the bar rests at `xp`. */
  fill?: BarFill;
  /** Bumps once per fill, so two alike fills both play. */
  fillKey?: number;
  testID?: string;
}) {
  const scale = useScale();
  const p = progressOf(xp);
  const shownLevel = fill ? fill.level : p.level;
  const from = fill ? shareIn(fill.level, fill.fromXp) : shareIn(p.level, xp);
  const to = fill ? (fill.levelsUp ? 1 : shareIn(fill.level, fill.toXp)) : from;
  const levelsUp = fill?.levelsUp ?? false;

  const share = useSharedValue(from);
  const burst = useSharedValue(0);

  useEffect(() => {
    if (from === to) {
      share.set(to);
    } else {
      share.set(from);
      share.set(
        withTiming(to, {
          duration: REVEAL_MS.fill,
          easing: Easing.out(Easing.cubic),
          reduceMotion: ReduceMotion.Never,
        }),
      );
    }
    if (levelsUp) {
      burst.set(
        withDelay(
          REVEAL_MS.fill,
          withSequence(
            withTiming(1, { duration: BURST_IN_MS, reduceMotion: ReduceMotion.Never }),
            withTiming(0, {
              duration: REVEAL_MS.burst - BURST_IN_MS,
              easing: Easing.out(Easing.quad),
              reduceMotion: ReduceMotion.Never,
            }),
          ),
        ),
      );
    }
    return () => {
      cancelAnimation(share);
      cancelAnimation(burst);
    };
    // `fillKey` restarts a fill that looks the same as the last one.
  }, [from, to, levelsUp, fillKey, share, burst]);

  const fillStyle = useAnimatedStyle(() => ({ width: `${share.get() * 100}%` }));
  const glowStyle = useAnimatedStyle(() => ({ opacity: burst.get() }));
  const swellStyle = useAnimatedStyle(() => ({ transform: [{ scaleY: 1 + burst.get() * 0.5 }] }));

  return (
    <View style={{ gap: space[1] * scale }}>
      <View style={styles.row}>
        <GameText variant="label" family="display" testID={`${testID}-level`}>
          {levelLabel(shownLevel)}
        </GameText>
        <GameText variant="caption" tabular color={color.ui.inkDim} testID={`${testID}-to-next`}>
          {fill ? toNextIn(fill.level, fill.toXp) : toNextLabel(xp)}
        </GameText>
      </View>
      <Animated.View style={swellStyle}>
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: radius.chip,
              boxShadow: `0px 0px ${16 * scale}px ${FILL}`,
            },
            glowStyle,
          ]}
        />
        <View
          testID={testID}
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={levelLabel(p.level)}
          accessibilityValue={{ min: 0, max: p.needed, now: p.into, text: toNextLabel(xp) }}
          style={{
            height: HEIGHT * scale,
            borderRadius: radius.chip,
            backgroundColor: color.ui.cardBody,
            borderColor: color.ui.surfaceEdge,
            borderWidth: 1,
            overflow: 'hidden',
          }}
        >
          <Animated.View
            testID={`${testID}-fill`}
            style={[{ height: '100%', backgroundColor: FILL }, fillStyle]}
          />
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
});
