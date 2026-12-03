/**
 * The "Your turn" banner (spec 0004, AC-4): sweeps across the table once each time your turn
 * opens, and is announced to screen readers. Under Reduce Motion it fades in and out in place.
 * Driven by the store's `banner` key (set by the runner at your turn's settle), never per frame.
 */
import { useEffect } from 'react';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { BANNER, TABLE } from '@/render/table/layout';
import { useMatchStore } from '@/stores/matchStore';
import { GameText } from '@/ui/GameText';
import { color, names, useMotion, useScale } from '@/ui/theme';

/** How long the banner rests in the middle before sweeping out, in ms. */
const HOLD_MS = 420;

export function TurnBanner() {
  const key = useMatchStore((s) => (s.banner?.kind === 'yourTurn' ? s.banner.key : null));
  const scale = useScale();
  const motion = useMotion();
  // -1 waits off the left edge, 0 rests in the middle, 1 has left on the right.
  const sweep = useSharedValue(-1);
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (key === null) return;
    AccessibilityInfo.announceForAccessibility(names.banner.yourTurn);
    const enter = motion.timing('base');
    const leave = motion.timing('base');
    if (motion.reduced) {
      sweep.set(0);
      opacity.set(withSequence(withTiming(1, enter), withDelay(HOLD_MS, withTiming(0, leave))));
      return;
    }
    sweep.set(-1);
    opacity.set(1);
    sweep.set(withSequence(withTiming(0, enter), withDelay(HOLD_MS, withTiming(1, leave))));
  }, [key, motion, sweep, opacity]);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateX: sweep.get() * TABLE.width * scale }],
  }));

  if (key === null) return null;
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="turn-banner"
      style={[
        styles.band,
        {
          top: (BANNER.y - BANNER.height / 2) * scale,
          height: BANNER.height * scale,
          width: TABLE.width * scale,
          borderColor: color.card.b.base,
          backgroundColor: color.card.b.dim,
          boxShadow: `0px 0px ${16 * scale}px ${color.card.b.base}`,
        },
        style,
      ]}
    >
      <GameText
        variant="title"
        color={color.ui.ink}
        glow={{ color: color.card.b.base, radius: 10 }}
        numberOfLines={1}
        align="center"
      >
        {names.banner.yourTurn}
      </GameText>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  band: {
    position: 'absolute',
    left: 0,
    justifyContent: 'center',
    borderTopWidth: 1,
    borderBottomWidth: 1,
  },
});
