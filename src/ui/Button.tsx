/**
 * `Button` (AC-6): a neon tube outline with a glowing label. On press it flares (glow 0.55 to
 * 1.0, outline 1.5 to 2.5), fills with its dim tint and scales to 0.96, all animated on the UI
 * thread through `useMotion()`. `blitz` is bigger and pulses. Disabled dims to 0.4.
 * Hit area is at least 44 × 44 (design units, and never under 44 points). A press plays its
 * `cue` (spec 0012 AC-17): `ui.tap` by default, `ui.go` for Play, never while disabled.
 */
import { useEffect, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { GameText } from '@/ui/GameText';
import { playPressCue, type PressCue } from '@/ui/pressCue';
import { flareLevel, usePressFlare } from '@/ui/pressFlare';
import { color, press, radius, size, space, useMotion, useScale } from '@/ui/theme';

export type ButtonVariant = 'primary' | 'secondary' | 'icon' | 'blitz';

const TUBES = {
  primary: { tube: color.card.b.base, fill: color.card.b.dim, label: color.card.b.base },
  secondary: { tube: color.ui.surfaceEdge, fill: color.ui.surfaceEdge, label: color.ui.ink },
  icon: { tube: color.ui.surfaceEdge, fill: color.ui.surfaceEdge, label: color.ui.ink },
  blitz: { tube: color.card.a.base, fill: color.card.a.dim, label: color.card.a.base },
} as const satisfies Record<ButtonVariant, { tube: string; fill: string; label: string }>;

const HEIGHT = { primary: 52, secondary: 48, icon: 44, blitz: 68 } as const;

interface CommonProps {
  onPress: () => void;
  disabled?: boolean;
  testID: string;
  /** Holds the flared look and reports `selected` to screen readers (an armed toggle). */
  selected?: boolean;
  /** Overrides the pulse. By default only `blitz` pulses, and only while enabled. */
  pulse?: boolean;
  /**
   * `switch` makes it an on/off toggle (spec 0012 AC-19; Settings #15 reuses it): `selected`
   * is the on state, reported to screen readers as `checked`.
   */
  role?: 'button' | 'switch';
  /** The sound and haptic on press (spec 0012 AC-17). Defaults to `tap`. */
  cue?: PressCue;
}

type ButtonProps =
  | (CommonProps & {
      variant: 'primary' | 'secondary' | 'blitz';
      label: string;
      icon?: ReactNode;
      accessibilityLabel?: string;
    })
  | (CommonProps & {
      variant: 'icon';
      icon: ReactNode;
      /** Required: an icon button has no visible text. */
      accessibilityLabel: string;
      label?: undefined;
    });

const DISABLED_OPACITY = 0.4;

export function Button(props: ButtonProps) {
  const { variant, onPress, disabled = false, testID, icon, selected = false } = props;
  const role = props.role ?? 'button';
  const cue = props.cue ?? 'tap';
  const scale = useScale();
  const motion = useMotion();
  const tube = TUBES[variant];
  const flare = usePressFlare(selected);
  const pulse = useSharedValue(0);
  const pulsing = props.pulse ?? (variant === 'blitz' && !disabled);

  const height = HEIGHT[variant] * scale;
  const minHit = Math.max(size.hit.min, size.hit.min * scale);
  const hitSlop = Math.max(0, (minHit - height) / 2);

  useEffect(() => {
    if (!pulsing || motion.reduced) {
      cancelAnimation(pulse);
      pulse.set(0);
      return;
    }
    const slow = motion.timing('slow');
    pulse.set(withRepeat(withSequence(withTiming(1, slow), withTiming(0, slow)), -1));
    return () => cancelAnimation(pulse);
  }, [pulsing, motion, pulse]);

  const tubeStyle = useAnimatedStyle(() => {
    const p = flareLevel(flare);
    return {
      transform: [{ scale: interpolate(p, [0, 1], [1, press.scale]) }],
      borderWidth: interpolate(p, [0, 1], [press.flareOutline.from, press.flareOutline.to]) * scale,
      backgroundColor: interpolateColor(p, [0, 1], [color.ui.surface, tube.fill]),
    };
  });

  const glowStyle = useAnimatedStyle(() => {
    const level = Math.max(flareLevel(flare), pulse.get() * 0.6);
    return { opacity: interpolate(level, [0, 1], [press.flareGlow.from, press.flareGlow.to]) };
  });

  const corner = variant === 'icon' ? height / 2 : radius.button * scale;
  const glowShadow = `0px 0px ${(variant === 'blitz' ? 18 : 12) * scale}px ${tube.tube}`;

  return (
    <Pressable
      testID={testID}
      accessibilityRole={role}
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      accessibilityState={
        role === 'switch' ? { disabled, checked: selected } : { disabled, selected }
      }
      disabled={disabled}
      hitSlop={hitSlop}
      onPress={() => {
        // Pressable never calls this while disabled, so a disabled button stays silent.
        playPressCue(cue);
        onPress();
      }}
      onPressIn={flare.onPressIn}
      onPressOut={flare.onPressOut}
      style={[
        { minHeight: minHit, minWidth: minHit, justifyContent: 'center' },
        disabled && styles.disabled,
      ]}
    >
      <View style={{ height }}>
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { borderRadius: corner, boxShadow: glowShadow },
            glowStyle,
          ]}
        />
        <Animated.View
          style={[
            styles.tube,
            {
              height,
              minWidth: variant === 'icon' ? height : undefined,
              borderRadius: corner,
              borderColor: tube.tube,
              paddingHorizontal: variant === 'icon' ? 0 : space[5] * scale,
              gap: space[2] * scale,
            },
            tubeStyle,
          ]}
        >
          {icon}
          {props.label !== undefined && (
            <GameText
              variant={variant === 'blitz' ? 'heading' : 'label'}
              family={variant === 'blitz' ? 'display' : undefined}
              weight={variant === 'blitz' ? 700 : 600}
              color={tube.label}
              glow={{ color: tube.tube, radius: variant === 'blitz' ? 10 : 6 }}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              style={variant === 'blitz' ? styles.blitzLabel : undefined}
            >
              {props.label}
            </GameText>
          )}
        </Animated.View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tube: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: DISABLED_OPACITY },
  blitzLabel: { letterSpacing: 2 },
});
