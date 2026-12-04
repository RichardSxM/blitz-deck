/**
 * The Shot Clock on the table (spec 0010 AC-9 to AC-11, AC-13).
 *
 * - `ClockRing`: a stroke just outside the active seat's chip that drains from full at the turn's
 *   settle to empty at its deadline. `PlayerChip` draws it when its `clock` prop is set.
 * - `HandClock`: on your turn, a thin bar along the top of your hand drains in step with your
 *   chip's ring, and in the last 3 seconds big 3, 2, 1 digits show just above it. With a screen
 *   reader on you hear "3 seconds" once per deadline as it turns urgent.
 *
 * Time left comes from the runner's `MatchClock` through `activeLeft`, every frame on the UI
 * thread, so the ring and the bar freeze on pause and never disagree. In the last
 * `CLOCK_URGENT_MS` both turn the warn color, thicken, and pulse once per second with the pulse
 * phase taken from the time left (so it beats with the deadline). Reduce Motion drops the pulse
 * and the digits' pop, and keeps the color, the thicker stroke and the digits. Nothing here is
 * drawn at the discard, and React state never drives a frame.
 */
import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Rect } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { CLOCK_URGENT_MS } from '@/match/budget';
import { activeLeft } from '@/render/activeClock';
import { CLOCK_BAR } from '@/render/table/layout';
import { screenReaderOn } from '@/services/screenReader';
import { useMatchStore, type MatchClock, type MatchStoreState } from '@/stores/matchStore';
import { GameText } from '@/ui/GameText';
import { clockFx, color, names, useMotion, useScale } from '@/ui/theme';

const CALM = color.ui.ink;
const URGENT = color.ui.warn;
const [CALM_STROKE, URGENT_STROKE] = clockFx.ringStroke;
const [CALM_BAR, URGENT_BAR] = clockFx.barHeight;
const [PULSE_LOW, PULSE_HIGH] = clockFx.urgentPulse;
const DIGITS = [3, 2, 1] as const;

// ---------------------------------------------------------------------------
// Pure clock math (worklets, so the frame callbacks and the tests share it)

/** True in the last `CLOCK_URGENT_MS` of a running clock. */
export function isUrgent(left: number): boolean {
  'worklet';
  return left > 0 && left <= CLOCK_URGENT_MS;
}

/**
 * The urgent pulse's opacity: bright as each second of time left begins, fading toward the next,
 * so it beats with the deadline, not the wall clock. Flat under Reduce Motion.
 */
export function pulseLevel(left: number, reduced: boolean): number {
  'worklet';
  if (reduced) return PULSE_HIGH;
  const phase = (left % clockFx.pulseMs) / clockFx.pulseMs;
  return PULSE_LOW + (PULSE_HIGH - PULSE_LOW) * phase;
}

/** The digit shown: `ceil(left / 1000)` while urgent, else 0 (none). 0 is never shown. */
export function clockDigit(left: number): number {
  'worklet';
  return isUrgent(left) ? Math.ceil(left / 1000) : 0;
}

// ---------------------------------------------------------------------------
// Store reads

/** The running turn deadline, or null (settling, Classic, over, error). */
function deadlineOf(s: MatchStoreState): number | null {
  if (s.status === 'over' || s.status === 'error' || !s.view) return null;
  return s.view.turn.deadline;
}

/** The clock's full length for the current stage. */
function spanOf(s: MatchStoreState): number {
  const v = s.view;
  if (!v) return 1;
  return v.turn.stage === 'drawnDecision' ? v.rules.drawDecisionMs : v.rules.turnMs;
}

/**
 * A shared value that holds the active ms left until `deadline` (starting at `span`), updated every frame on the UI
 * thread from the runner's clock. `onFrame` runs on the UI thread after each update.
 */
function useTimeLeft(
  deadline: number,
  span: number,
  clock: MatchClock,
  onFrame?: (left: number) => void,
): SharedValue<number> {
  const clockSV = useSharedValue(clock);
  // Full until the first frame reads the clock (the clock appears full at its settle).
  const left = useSharedValue(span);

  useEffect(() => {
    clockSV.set(clock);
  }, [clock, clockSV]);

  useFrameCallback(() => {
    'worklet';
    const ms = activeLeft(clockSV.get(), performance.now(), deadline);
    left.set(ms);
    onFrame?.(ms);
  });
  return left;
}

// ---------------------------------------------------------------------------
// The chip ring

const AnimatedRect = Animated.createAnimatedComponent(Rect);

/** How far the ring's box reaches past the chip, in design units. */
export const CLOCK_RING_REACH = clockFx.ringGap + URGENT_STROKE;

function RingStroke({
  w,
  h,
  left,
  span,
  tint,
  urgent,
}: {
  w: number;
  h: number;
  left: SharedValue<number>;
  span: number;
  tint: string;
  /** This stroke shows while urgent (warn), or while calm. */
  urgent: boolean;
}) {
  const scale = useScale();
  const motion = useMotion();
  const reduced = motion.reduced;
  const inset = (URGENT_STROKE / 2) * scale;
  const rw = w - inset * 2;
  const rh = h - inset * 2;
  const r = rh / 2;
  const perimeter = 2 * (rw - 2 * r) + 2 * Math.PI * r;

  const props = useAnimatedProps(() => {
    const ms = left.get();
    const on = isUrgent(ms) === urgent;
    const fraction = Math.min(1, ms / Math.max(1, span));
    return {
      strokeDashoffset: perimeter * (1 - fraction),
      strokeWidth: (urgent ? URGENT_STROKE : CALM_STROKE) * scale,
      opacity: on ? (urgent ? pulseLevel(ms, reduced) : clockFx.calmOpacity) : 0,
    };
  });

  return (
    <AnimatedRect
      x={inset}
      y={inset}
      width={rw}
      height={rh}
      rx={r}
      ry={r}
      fill="none"
      stroke={tint}
      strokeLinecap="round"
      strokeDasharray={`${perimeter} ${perimeter}`}
      animatedProps={props}
    />
  );
}

function RingDrawing({
  w,
  h,
  deadline,
  span,
  clock,
}: {
  w: number;
  h: number;
  deadline: number;
  span: number;
  clock: MatchClock;
}) {
  const left = useTimeLeft(deadline, span, clock);
  return (
    <Svg width={w} height={h}>
      <RingStroke w={w} h={h} left={left} span={span} tint={CALM} urgent={false} />
      <RingStroke w={w} h={h} left={left} span={span} tint={URGENT} urgent />
    </Svg>
  );
}

/**
 * The ring around a chip whose seat is current (AC-9). It fills its parent chip with insets of
 * `CLOCK_RING_REACH`, measures itself, and draws nothing while the deadline is null.
 */
export function ClockRing({ testID }: { testID: string }) {
  const scale = useScale();
  const deadline = useMatchStore(deadlineOf);
  const span = useMatchStore(spanOf);
  const clock = useMatchStore((s) => s.clock);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width !== box.w || height !== box.h) setBox({ w: width, h: height });
  };
  const reach = -CLOCK_RING_REACH * scale;

  return (
    <View
      pointerEvents="none"
      onLayout={onLayout}
      testID={deadline !== null ? testID : undefined}
      style={[styles.abs, { top: reach, bottom: reach, left: reach, right: reach }]}
    >
      {deadline !== null && clock !== null && box.w > 0 && (
        <RingDrawing
          key={deadline}
          w={box.w}
          h={box.h}
          deadline={deadline}
          span={span}
          clock={clock}
        />
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Your hand bar and the digits

/** AC-13: "3 seconds", politely, only with a screen reader on. */
export function announceWarning(): void {
  if (!screenReaderOn()) return;
  AccessibilityInfo.announceForAccessibilityWithOptions(names.clock.warning, {
    queue: true,
    priority: 'low',
  });
}

function Digit({ n, left }: { n: number; left: SharedValue<number> }) {
  const scale = useScale();
  const motion = useMotion();
  const reduced = motion.reduced;
  const style = useAnimatedStyle(() => {
    const ms = left.get();
    const on = clockDigit(ms) === n;
    // The pop: from `digitPopScale` down to 1 over `digitPopMs` after the digit appears.
    const since = n * 1000 - ms;
    const pop = reduced ? 0 : Math.max(0, 1 - since / clockFx.digitPopMs);
    return {
      opacity: on ? 1 : 0,
      transform: [{ scale: 1 + (clockFx.digitPopScale - 1) * pop }],
    };
  });
  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, styles.center, style]}
    >
      <GameText
        variant="hero"
        align="center"
        fixed
        tabular
        color={URGENT}
        glow={{ color: URGENT, radius: 12 }}
        style={{
          fontSize: clockFx.digitSize * scale,
          lineHeight: clockFx.digitSize * 1.15 * scale,
        }}
      >
        {String(n)}
      </GameText>
    </Animated.View>
  );
}

function HandBarDrawing({
  deadline,
  span,
  clock,
}: {
  deadline: number;
  span: number;
  clock: MatchClock;
}) {
  const scale = useScale();
  const motion = useMotion();
  const reduced = motion.reduced;
  const warned = useSharedValue(false);
  // One flip per deadline (never per frame): the digits mount once the clock turns urgent.
  const [urgentShown, setUrgentShown] = useState(false);
  const onUrgent = useCallback(() => {
    setUrgentShown(true);
    announceWarning();
  }, []);
  const left = useTimeLeft(deadline, span, clock, (ms) => {
    'worklet';
    // AC-11, AC-13: once per deadline, as the time left turns urgent.
    if (!warned.get() && isUrgent(ms)) {
      warned.set(true);
      scheduleOnRN(onUrgent);
    }
  });
  const width = CLOCK_BAR.width * scale;

  const fill = useAnimatedStyle(() => {
    const ms = left.get();
    const urgent = isUrgent(ms);
    return {
      width: width * Math.min(1, ms / Math.max(1, span)),
      height: (urgent ? URGENT_BAR : CALM_BAR) * scale,
      backgroundColor: urgent ? URGENT : CALM,
      opacity: urgent ? pulseLevel(ms, reduced) : clockFx.calmOpacity,
    };
  });

  return (
    <>
      <View
        testID="clock-bar"
        pointerEvents="none"
        style={[
          styles.abs,
          styles.barTrack,
          {
            left: CLOCK_BAR.x * scale,
            top: CLOCK_BAR.y * scale,
            width,
            height: URGENT_BAR * scale,
          },
        ]}
      >
        <Animated.View style={[styles.barFill, { borderRadius: URGENT_BAR * scale }, fill]} />
      </View>
      {urgentShown && (
        <View
          testID="clock-digits"
          pointerEvents="none"
          style={[
            styles.abs,
            {
              left: (CLOCK_BAR.x + CLOCK_BAR.width / 2 - clockFx.digitSize) * scale,
              top: (CLOCK_BAR.y - clockFx.digitSize * 1.2) * scale,
              width: clockFx.digitSize * 2 * scale,
              height: clockFx.digitSize * 1.2 * scale,
            },
          ]}
        >
          {DIGITS.map((n) => (
            <Digit key={n} n={n} left={left} />
          ))}
        </View>
      )}
    </>
  );
}

/** Your hand's clock (AC-10, AC-11, AC-13): shown only on your turn while the deadline is set. */
export function HandClock() {
  const deadline = useMatchStore((s) => (s.view?.current === 0 ? deadlineOf(s) : null));
  const span = useMatchStore(spanOf);
  const clock = useMatchStore((s) => s.clock);
  if (deadline === null || clock === null) return null;
  return <HandBarDrawing key={deadline} deadline={deadline} span={span} clock={clock} />;
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  center: { alignItems: 'center', justifyContent: 'center' },
  barTrack: { justifyContent: 'center', backgroundColor: color.ui.surface },
  barFill: { position: 'absolute', left: 0 },
});
