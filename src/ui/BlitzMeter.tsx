/**
 * `BlitzMeter` (AC-7): one segment per step from 0 to `max`. Cells light one by one, the
 * bar's glow rises with fill, and it pulses when full (not under Reduce Motion).
 * `max` comes from the match ruleset (`meterMax`), `value` from `SeatState.meter` (#5, #8).
 */
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { GameText } from '@/ui/GameText';
import { color, space, useMotion, useScale } from '@/ui/theme';

const LIT = color.card.a.base;
const CELL_HEIGHT = 14;
const STAGGER_MS = 40;

function Segment({ lit, index }: { lit: boolean; index: number }) {
  const scale = useScale();
  const motion = useMotion();
  const level = useSharedValue(lit ? 1 : 0);

  useEffect(() => {
    const delay = motion.reduced ? 0 : index * STAGGER_MS;
    level.set(withDelay(delay, withTiming(lit ? 1 : 0, motion.timing('quick'))));
  }, [lit, index, motion, level]);

  const fill = useAnimatedStyle(() => ({ opacity: level.get() }));

  return (
    <View
      style={[
        styles.cell,
        { height: CELL_HEIGHT * scale, borderRadius: 4 * scale, borderColor: color.ui.surfaceEdge },
      ]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: LIT }, fill]} />
    </View>
  );
}

export function BlitzMeter({
  value,
  max,
  glowKey = 0,
  testID,
}: {
  value: number;
  max: number;
  /** Each change plays one beat of the full pulse (a chain landed, spec 0007 AC-14). */
  glowKey?: number;
  testID: string;
}) {
  const scale = useScale();
  const motion = useMotion();
  const steps = Math.max(1, Math.floor(max));
  const now = Math.min(steps, Math.max(0, Math.round(value)));
  const full = now === steps;
  const glow = useSharedValue(0);
  // The key on mount is history (an earlier match), not a new chain.
  const seenKey = useRef(glowKey);

  useEffect(() => {
    const target = 0.15 + 0.85 * (now / steps);
    const slow = motion.timing('slow');
    const beat = glowKey !== seenKey.current;
    seenKey.current = glowKey;
    if (full && !motion.reduced) {
      glow.set(withRepeat(withSequence(withTiming(1, slow), withTiming(0.6, slow)), -1));
    } else if (beat) {
      glow.set(withSequence(withTiming(1, slow), withTiming(target, slow)));
    } else {
      glow.set(withTiming(target, motion.timing('base')));
    }
    return () => cancelAnimation(glow);
  }, [now, steps, full, glowKey, motion, glow]);

  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.get() }));

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Blitz meter, ${now} of ${steps}`}
      accessibilityValue={{ min: 0, max: steps, now }}
      style={{ gap: space[1] * scale }}
    >
      <View style={styles.header}>
        <GameText variant="label" family="display" weight={700} color={LIT}>
          BLITZ!
        </GameText>
        <GameText variant="caption" fixed tabular color={color.ui.inkDim}>
          {now}/{steps}
        </GameText>
      </View>
      <View>
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { borderRadius: 4 * scale, boxShadow: `0px 0px ${14 * scale}px ${LIT}` },
            glowStyle,
          ]}
        />
        <View style={[styles.row, { gap: space[1] * scale }]}>
          {Array.from({ length: steps }, (_, i) => (
            <Segment key={i} index={i} lit={i < now} />
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  row: { flexDirection: 'row' },
  cell: {
    flex: 1,
    overflow: 'hidden',
    borderWidth: 1,
    backgroundColor: color.ui.cardBody,
  },
});
