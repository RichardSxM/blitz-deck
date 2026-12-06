/**
 * The BLITZ! button (spec 0004, AC-7, `blitz-button`). It lights on your turn when some legal
 * play leaves exactly 1 card (`blitzLit`: 2 cards in Classic, or a long enough chain in Blitz,
 * spec 0007 AC-11). A tap arms the call, and it holds its flare with `selected` true. It pulses
 * while your BLITZ! window is open with 1 card left (a tap calls it at once), and a ring drains
 * around it once the window's deadline is set. The runner decides what a tap does.
 */
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Rect } from 'react-native-svg';

import { blitzLit } from '@/match/blitzRule';
import type { MatchRunner } from '@/match/runner';
import { matchStore, useMatchStore } from '@/stores/matchStore';
import { Button } from '@/ui/Button';
import { color, radius, useMotion, useScale } from '@/ui/theme';
import { useSpotlightTarget } from '@/ui/tutorial/spotlightTargets';

export interface BlitzState {
  lit: boolean;
  late: boolean;
  armed: boolean;
}

export function useBlitzState(): BlitzState {
  return useMatchStore((s) => {
    const v = s.view;
    if (!v || s.status !== 'playing') return NONE;
    const lit = blitzLit(v, s.hints?.playable.length ?? 0, s.chainMap);
    const late =
      v.hand.length === 1 && !v.calledBlitz && v.blitzDeadlines.some((w) => w.seat === 0);
    if (!lit && !late && !s.blitzArmed) return NONE;
    return pick(lit, late, s.blitzArmed);
  });
}

const NONE: BlitzState = { lit: false, late: false, armed: false };
const CACHE = new Map<number, BlitzState>();

/** Stable objects per combination, so the store selector does not re-render every publish. */
function pick(lit: boolean, late: boolean, armed: boolean): BlitzState {
  const key = (lit ? 1 : 0) | (late ? 2 : 0) | (armed ? 4 : 0);
  let value = CACHE.get(key);
  if (!value) {
    value = { lit, late, armed };
    CACHE.set(key, value);
  }
  return value;
}

const AnimatedRect = Animated.createAnimatedComponent(Rect);
/** Gap between the button's tube and the ring, in design units. */
const RING_GAP = 5;
const RING_STROKE = 2.5;

/**
 * Your BLITZ! window's countdown (AC-7): starts full at the window's length and drains to empty
 * at its deadline. It freezes while the match is paused, because active time does too.
 */
function CountdownRing({ width, height }: { width: number; height: number }) {
  const scale = useScale();
  const motion = useMotion();
  const deadline = useMatchStore(
    (s) => s.view?.blitzDeadlines.find((w) => w.seat === 0)?.deadline ?? null,
  );
  const windowMs = useMatchStore((s) => s.view?.rules.blitzCallMs ?? 0);
  const paused = useMatchStore((s) => s.status === 'paused');
  const progress = useSharedValue(1);
  const startedFor = useRef<number | null>(null);

  const gap = RING_GAP * scale;
  const w = width + gap * 2;
  const h = height + gap * 2;
  const r = Math.min(h / 2, radius.button * scale + gap);
  const perimeter = 2 * (w - 2 * r) + 2 * (h - 2 * r) + 2 * Math.PI * r;

  useEffect(() => {
    if (deadline === null || windowMs <= 0) return;
    if (startedFor.current !== deadline) {
      startedFor.current = deadline;
      // Read once when the deadline appears: later publishes must not restart the drain.
      const now = matchStore.getState().view?.now ?? deadline - windowMs;
      progress.set(Math.min(1, Math.max(0, (deadline - now) / windowMs)));
    }
    if (paused) {
      cancelAnimation(progress);
      return;
    }
    // Game time, not style: a linear drain over exactly the time left in the window.
    const left = progress.get() * windowMs;
    progress.set(
      withTiming(0, { ...motion.timing('base'), duration: left, easing: Easing.linear }),
    );
    return () => cancelAnimation(progress);
  }, [deadline, windowMs, paused, motion, progress]);

  const ringProps = useAnimatedProps(() => ({
    strokeDashoffset: perimeter * (1 - progress.get()),
  }));

  if (deadline === null || width === 0) return null;
  const stroke = RING_STROKE * scale;
  return (
    <Svg
      pointerEvents="none"
      width={w}
      height={h}
      style={[styles.ring, { left: -gap, top: -gap }]}
      testID="blitz-countdown"
    >
      <AnimatedRect
        x={stroke / 2}
        y={stroke / 2}
        width={w - stroke}
        height={h - stroke}
        rx={r}
        ry={r}
        fill="none"
        stroke={color.card.a.base}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${perimeter} ${perimeter}`}
        animatedProps={ringProps}
      />
    </Svg>
  );
}

export function BlitzButton({ runner }: { runner: MatchRunner }) {
  const { setNode: spotRef, onLayout: spotLayout } = useSpotlightTarget('blitz-button');
  const { lit, late, armed } = useBlitzState();
  const [box, setBox] = useState({ width: 0, height: 0 });
  const enabled = lit || late || armed;
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width !== box.width || height !== box.height) setBox({ width, height });
  };

  let label = 'BLITZ!';
  if (armed) label = 'BLITZ!, armed';
  else if (late) label = 'BLITZ!, call it now';

  return (
    <View
      ref={spotRef}
      onLayout={(e) => {
        onLayout(e);
        spotLayout();
      }}
      testID="blitz-slot"
    >
      <Button
        variant="blitz"
        label="BLITZ!"
        accessibilityLabel={label}
        disabled={!enabled}
        selected={armed}
        pulse={late}
        testID="blitz-button"
        onPress={() => runner.tapBlitz(performance.now())}
      />
      {late && <CountdownRing width={box.width} height={box.height} />}
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { position: 'absolute' },
});
