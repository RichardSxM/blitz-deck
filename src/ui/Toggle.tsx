/**
 * `Toggle` (spec 0014 AC-3): a settings row with the label on the left and a neon tube switch on
 * the right. The whole row is the hit target, at least 44 tall. On, the tube and thumb light in
 * `toggle.onColor` with glow; off, the tube is Ink Dim at `toggle.offOpacity` with no glow and
 * the thumb sits left, so the state never reads by color alone. The thumb slides on the UI
 * thread with the `snappy` spring (`quick` timing under Reduce Motion). Plays no sound: the
 * caller decides the cue.
 */
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';

import { GameText } from '@/ui/GameText';
import { animateTo, color, size, space, toggle, useMotion, useScale } from '@/ui/theme';

export interface ToggleProps {
  label: string;
  value: boolean;
  onChange: (next: boolean) => void;
  testID: string;
}

const ON = toggle.onColor;
const OFF = color.ui.inkDim;

export function Toggle({ label, value, onChange, testID }: ToggleProps) {
  const scale = useScale();
  const motion = useMotion();
  const on = useSharedValue(value ? 1 : 0);

  useEffect(() => {
    on.set(animateTo(value ? 1 : 0, motion.spring('snappy')));
  }, [value, motion, on]);

  const width = toggle.trackWidth * scale;
  const height = toggle.trackHeight * scale;
  const thumb = toggle.thumbSize * scale;
  const inset = (height - thumb) / 2;
  const travel = width - thumb - inset * 2;

  const tubeStyle = useAnimatedStyle(() => ({
    borderColor: interpolateColor(on.get(), [0, 1], [OFF, ON]),
    opacity: interpolate(on.get(), [0, 1], [toggle.offOpacity, 1]),
  }));
  const glowStyle = useAnimatedStyle(() => ({ opacity: on.get() }));
  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: on.get() * travel }],
    backgroundColor: interpolateColor(on.get(), [0, 1], [OFF, ON]),
  }));

  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      style={({ pressed }) => [
        styles.row,
        {
          minHeight: Math.max(size.hit.min, size.hit.min * scale),
          gap: space[3] * scale,
          paddingVertical: space[1] * scale,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      <GameText variant="body" color={color.ui.ink} style={styles.label}>
        {label}
      </GameText>
      <View pointerEvents="none" style={{ width, height }}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { borderRadius: height / 2, boxShadow: `0px 0px ${10 * scale}px ${ON}` },
            glowStyle,
          ]}
        />
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: height / 2,
              borderWidth: 2 * scale,
              backgroundColor: color.ui.surface,
            },
            tubeStyle,
          ]}
        />
        <Animated.View
          style={[
            styles.thumb,
            {
              top: inset,
              left: inset,
              width: thumb,
              height: thumb,
              borderRadius: thumb / 2,
            },
            thumbStyle,
          ]}
        >
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              { borderRadius: thumb / 2, boxShadow: `0px 0px ${8 * scale}px ${ON}` },
              glowStyle,
            ]}
          />
        </Animated.View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  label: { flex: 1 },
  thumb: { position: 'absolute' },
});
