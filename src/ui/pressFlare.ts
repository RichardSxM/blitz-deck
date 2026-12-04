/**
 * The press flare (spec 0003, AC-6), shared by `Button` and `ChoiceChips` (spec 0006): two UI
 * thread levels, `pressed` (finger down) and `held` (selected or lit), each 0 to 1. Callers
 * map `flareLevel` onto their own outline, glow and fill. With `enabled` false the press does
 * not flare (chips under Reduce Motion); `held` still follows `selected`.
 */
import { useEffect } from 'react';
import { useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import { press, useMotion } from '@/ui/theme';

export interface PressFlare {
  pressed: SharedValue<number>;
  held: SharedValue<number>;
  onPressIn: () => void;
  onPressOut: () => void;
}

export function usePressFlare(selected: boolean, enabled = true): PressFlare {
  const motion = useMotion();
  const pressed = useSharedValue(0);
  const held = useSharedValue(selected ? 1 : 0);

  useEffect(() => {
    held.set(withTiming(selected ? 1 : 0, motion.timing('quick')));
  }, [selected, motion, held]);

  return {
    pressed,
    held,
    onPressIn: () => {
      if (enabled) pressed.set(withTiming(1, motion.timing(press.in)));
    },
    onPressOut: () => {
      if (enabled) pressed.set(withTiming(0, motion.timing(press.out)));
    },
  };
}

/** The flare level a frame draws with: the stronger of pressed and held. */
export function flareLevel(flare: Pick<PressFlare, 'pressed' | 'held'>): number {
  'worklet';
  return Math.max(flare.pressed.get(), flare.held.get());
}
