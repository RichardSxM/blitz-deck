/**
 * `ChoiceChips` (spec 0006, AC-2, AC-9): a labeled row of radio chips, exactly one lit. Lit
 * chips glow in the Cyan tube with its dim fill; unlit chips rest in the Violet Edge tube.
 * Chips share the row's width, are at least 44 tall (growing with large text), and flare on
 * press through the same worklet as `Button`, except under Reduce Motion. Changing the
 * selection plays the row's `cue` (spec 0012 AC-17); tapping the lit chip plays nothing.
 */
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { interpolate, interpolateColor, useAnimatedStyle } from 'react-native-reanimated';

import { GameText } from '@/ui/GameText';
import { playPressCue, type PressCue } from '@/ui/pressCue';
import { flareLevel, usePressFlare } from '@/ui/pressFlare';
import { color, press, radius, size, space, useMotion, useScale } from '@/ui/theme';

export interface ChoiceOption<T extends string | number> {
  value: T;
  label: string;
  /** Spoken name when the visible label is not enough ("1" reads as "1 rival"). */
  accessibilityLabel?: string;
  testID: string;
}

export interface ChoiceChipsProps<T extends string | number> {
  /** The row's visible and spoken name. */
  label: string;
  options: readonly ChoiceOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** On the radio group itself. */
  testID?: string;
  /** Sits at the row's right, outside the radio group (the Home character tile, spec 0008). */
  trailing?: ReactNode;
  /** The sound and haptic when the selection changes (spec 0012 AC-17). Defaults to `tap`. */
  cue?: PressCue;
}

const LIT = { tube: color.card.b.base, fill: color.card.b.dim, label: color.card.b.base };
const UNLIT = { tube: color.ui.surfaceEdge, label: color.ui.ink };

export function ChoiceChips<T extends string | number>({
  label,
  options,
  value,
  onChange,
  testID,
  trailing,
  cue = 'tap',
}: ChoiceChipsProps<T>) {
  const scale = useScale();
  return (
    <View style={{ gap: space[2] * scale }}>
      {/* The radio group below carries this name, so the text itself is hidden from readers. */}
      <GameText
        variant="label"
        color={color.ui.ink}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.rowLabel}
      >
        {label}
      </GameText>
      <View style={[styles.row, { gap: space[2] * scale }]}>
        {/* Not `accessible`: that would merge the chips into one element on iOS. */}
        <View
          testID={testID}
          accessibilityRole="radiogroup"
          accessibilityLabel={label}
          style={[styles.row, styles.group, { gap: space[2] * scale }]}
        >
          {options.map((option) => (
            <Chip
              key={String(option.value)}
              option={option}
              lit={option.value === value}
              onPress={() => {
                if (option.value === value) return onChange(option.value);
                playPressCue(cue);
                onChange(option.value);
              }}
            />
          ))}
        </View>
        {trailing}
      </View>
    </View>
  );
}

function Chip<T extends string | number>({
  option,
  lit,
  onPress,
}: {
  option: ChoiceOption<T>;
  lit: boolean;
  onPress: () => void;
}) {
  const scale = useScale();
  const motion = useMotion();
  const flare = usePressFlare(lit, !motion.reduced);
  const minHit = Math.max(size.hit.min, size.hit.min * scale);
  const corner = radius.chip;

  const tubeStyle = useAnimatedStyle(() => {
    const level = flareLevel(flare);
    return {
      transform: [{ scale: interpolate(flare.pressed.get(), [0, 1], [1, press.scale]) }],
      borderWidth:
        interpolate(level, [0, 1], [press.flareOutline.from, press.flareOutline.to]) * scale,
      borderColor: interpolateColor(flare.held.get(), [0, 1], [UNLIT.tube, LIT.tube]),
      backgroundColor: interpolateColor(level, [0, 1], [color.ui.surface, LIT.fill]),
    };
  });

  const glowStyle = useAnimatedStyle(() => ({
    opacity: interpolate(flareLevel(flare), [0, 1], [press.flareGlow.from, press.flareGlow.to]),
  }));

  const tint = lit ? LIT.tube : UNLIT.tube;

  return (
    <Pressable
      testID={option.testID}
      accessibilityRole="radio"
      accessibilityLabel={option.accessibilityLabel ?? option.label}
      accessibilityState={{ checked: lit }}
      onPress={onPress}
      onPressIn={flare.onPressIn}
      onPressOut={flare.onPressOut}
      style={[styles.chip, { minHeight: minHit }]}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { borderRadius: corner, boxShadow: `0px 0px ${10 * scale}px ${tint}` },
          glowStyle,
        ]}
      />
      <Animated.View
        style={[
          styles.tube,
          {
            minHeight: minHit,
            borderRadius: corner,
            paddingHorizontal: space[3] * scale,
            paddingVertical: space[2] * scale,
          },
          tubeStyle,
        ]}
      >
        <GameText
          variant="label"
          color={lit ? LIT.label : UNLIT.label}
          glow={lit ? { color: LIT.tube, radius: 6 } : undefined}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          {option.label}
        </GameText>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  group: { flex: 1 },
  rowLabel: { textTransform: 'uppercase', letterSpacing: 2 },
  chip: { flex: 1, justifyContent: 'center' },
  tube: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
