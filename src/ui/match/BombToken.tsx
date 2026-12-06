/**
 * The Hot Potato Bomb on the table (spec 0011 AC-10 to AC-13).
 *
 * - `BombToken`: the lit bomb sits above the holder's chip's top right corner, clear of the clock
 *   ring, the stack alert ring and the frozen and shielded marks. The Bomb glyph inside a fuse
 *   ring that burns from full to empty over `fuseMs`, with a spark at its burning end; full and
 *   still while `explodesAt` is null (the lighting beat). In the last `BOMB_DIGITS_MS` big digits
 *   5 to 1 show on the token and it pulses once per second, with the phase taken from the time
 *   left; at 0 (the blast tick still pending) the digits and the pulse hide, so 0 never shows.
 *   While `BombFlight` flies a token to this chip, the chip's own token stays hidden, then pops in
 *   as the flight lands. `PlayerChip` draws it, and the token records the chip's size so the
 *   flight and the blast aim at the real spot.
 * - `BombHeat`: while you hold the bomb, a heat glow rises from the bottom of your hand zone up to
 *   its top edge, behind your cards. Its pulse quickens as the fuse burns (1200 ms at full to
 *   300 ms at 1 s left). With a screen reader on you hear "Bomb, 5 seconds" once per hold as the
 *   fuse crosses `BOMB_DIGITS_MS`.
 *
 * Reduce Motion drops the pulses and the spark's flicker: the digits stay, and the heat glow is
 * steady, its opacity rising as the fuse burns, so the cue never relies on motion alone.
 *
 * Time left comes from the runner's `MatchClock` through `activeLeft` every frame on the UI thread,
 * so the fuse, the digits, the pulses and the warning freeze on pause, and React state never
 * drives a frame. The digits are stacked labels whose opacity a worklet drives. Nothing is drawn
 * at the discard.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { BOMB_DIGITS_MS } from '@/match/budget';
import type { MatchRunner } from '@/match/runner';
import { CARD_ICON_VIEWBOX, cardIcons } from '@/render/cards/icons';
import { recordChipSize, useFlyingTo } from '@/render/table/bombSpot';
import { BOMB_HEAT, BOMB_TOKEN } from '@/render/table/layout';
import { screenReaderOn } from '@/services/screenReader';
import { matchStore, useMatchStore, type MatchClock } from '@/stores/matchStore';
import { GameText } from '@/ui/GameText';
import { animateTo, bombFx, color, names, useMotion, useScale } from '@/ui/theme';
import { useSpotlightTarget } from '@/ui/tutorial/spotlightTargets';

import { useTimeLeft } from './useTimeLeft';

const DIGITS = [5, 4, 3, 2, 1] as const;
const GLOW = color.bomb.glow;
const CORE = color.bomb.core;
const [HALO_LOW, HALO_HIGH] = bombFx.urgentHalo;
const [HEAT_SLOW, HEAT_FAST] = bombFx.heatPulseMs;

/** The lit bomb a chip shows: the view's `bomb` without the holder. */
export interface ChipBomb {
  explodesAt: number | null;
  fuseMs: number;
}

// ---------------------------------------------------------------------------
// Pure fuse math (worklets, so the frame callbacks and the tests share it)

/** True while the digits show: at `BOMB_DIGITS_MS` or less and above 0. */
export function bombUrgent(left: number): boolean {
  'worklet';
  return left > 0 && left <= BOMB_DIGITS_MS;
}

/** The digit shown: `max(1, ceil(left / 1000))` while urgent, else 0 (none). 0 never shows. */
export function bombDigit(left: number): number {
  'worklet';
  return bombUrgent(left) ? Math.max(1, Math.ceil(left / 1000)) : 0;
}

/**
 * The urgent pulse's phase: 1 as each second of fuse left begins, falling to 0 toward the next,
 * from `left % 1000`, so it beats with the fuse, not the wall clock. 0 when not urgent or reduced.
 */
export function bombPulse(left: number, reduced: boolean): number {
  'worklet';
  if (reduced || !bombUrgent(left)) return 0;
  return (left % 1000) / 1000;
}

/** The halo's opacity behind an urgent token: pulsing, steady under Reduce Motion, else 0. */
export function haloLevel(left: number, reduced: boolean): number {
  'worklet';
  if (!bombUrgent(left)) return 0;
  if (reduced) return HALO_HIGH;
  return HALO_LOW + (HALO_HIGH - HALO_LOW) * bombPulse(left, false);
}

/**
 * Where the fuse's burning end sits, in radians: the ring burns from twelve o'clock clockwise, so
 * a full fuse ends back at the top and the end walks back toward it as the fuse burns.
 */
export function sparkAngle(fraction: number): number {
  'worklet';
  return -Math.PI / 2 + Math.PI * 2 * Math.min(1, Math.max(0, fraction));
}

/** The heat pulse's period: `heatPulseMs[0]` at a full fuse down to `[1]` at 1 s left. */
export function heatPeriod(left: number, fuseMs: number): number {
  'worklet';
  const t = Math.min(1, Math.max(0, (left - 1000) / Math.max(1, fuseMs - 1000)));
  return HEAT_FAST + (HEAT_SLOW - HEAT_FAST) * t;
}

/** The heat glow's level at a pulse phase (0 to 1): peak at phase 0, trough at `heatFloor`. */
export function heatLevel(phase: number): number {
  'worklet';
  return bombFx.heatFloor + (1 - bombFx.heatFloor) * (0.5 + 0.5 * Math.cos(phase * Math.PI * 2));
}

/** Reduce Motion: a steady heat level that rises from `heatFloor` to 1 as the fuse burns. */
export function heatSteady(left: number, fuseMs: number): number {
  'worklet';
  const burnt = 1 - Math.min(1, Math.max(0, left / Math.max(1, fuseMs)));
  return bombFx.heatFloor + (1 - bombFx.heatFloor) * burnt;
}

/** "1 second" or "N seconds", for the spoken bomb lines. */
export function secondsWords(s: number): string {
  return `${s} ${s === 1 ? 'second' : 'seconds'}`;
}

// ---------------------------------------------------------------------------
// The token

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

function ringGeometry(scale: number) {
  const d = BOMB_TOKEN.size * scale;
  const stroke = bombFx.fuseStroke * scale;
  const r = (d - stroke) / 2;
  return { d, stroke, r, perimeter: 2 * Math.PI * r };
}

function FuseRing({ left, fuseMs }: { left: SharedValue<number> | null; fuseMs: number }) {
  const { d, stroke, r, perimeter } = ringGeometry(useScale());
  const props = useAnimatedProps(() => {
    const fraction = left ? Math.min(1, left.get() / Math.max(1, fuseMs)) : 1;
    return { strokeDashoffset: perimeter * (1 - fraction) };
  });
  return (
    <Svg width={d} height={d} style={StyleSheet.absoluteFill}>
      {/* Burns down toward twelve o'clock. */}
      <AnimatedCircle
        cx={d / 2}
        cy={d / 2}
        r={r}
        fill="none"
        stroke={GLOW}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${perimeter} ${perimeter}`}
        transform={`rotate(-90 ${d / 2} ${d / 2})`}
        animatedProps={props}
      />
    </Svg>
  );
}

/** The spark at the fuse's burning end: it walks with the fuse and flickers (still if reduced). */
function Spark({ left, fuseMs }: { left: SharedValue<number>; fuseMs: number }) {
  const scale = useScale();
  const reduced = useMotion().reduced;
  const { d, r } = ringGeometry(scale);
  const s = bombFx.sparkSize * scale;
  const style = useAnimatedStyle(() => {
    const ms = left.get();
    const angle = sparkAngle(ms / Math.max(1, fuseMs));
    // Flicker from the fuse's own time, so it freezes on pause.
    const flicker = reduced ? 1 : 1 + 0.3 * Math.sin(ms / 23) * Math.cos(ms / 61);
    return {
      opacity: ms > 0 ? 1 : 0,
      transform: [
        { translateX: d / 2 + r * Math.cos(angle) - s / 2 },
        { translateY: d / 2 + r * Math.sin(angle) - s / 2 },
        { scale: flicker },
      ],
    };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.spark,
        {
          width: s,
          height: s,
          borderRadius: s / 2,
          backgroundColor: CORE,
          boxShadow: `0px 0px ${6 * scale}px ${GLOW}`,
        },
        style,
      ]}
    />
  );
}

function Glyph({ left }: { left: SharedValue<number> | null }) {
  const scale = useScale();
  const inner = (BOMB_TOKEN.size - bombFx.fuseStroke * 2 - 6) * scale;
  const style = useAnimatedStyle(() => ({
    opacity: left && bombUrgent(left.get()) ? bombFx.glyphUnderDigits : 1,
  }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.center, style]}>
      <Svg width={inner} height={inner} viewBox={`0 0 ${CARD_ICON_VIEWBOX} ${CARD_ICON_VIEWBOX}`}>
        <Path
          d={cardIcons.bomb}
          fill="none"
          stroke={CORE}
          strokeWidth={4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </Animated.View>
  );
}

function Digit({ n, left }: { n: number; left: SharedValue<number> }) {
  const scale = useScale();
  const style = useAnimatedStyle(() => ({ opacity: bombDigit(left.get()) === n ? 1 : 0 }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.center, style]}>
      <GameText
        variant="hero"
        align="center"
        fixed
        tabular
        color={CORE}
        glow={{ color: GLOW, radius: 8 }}
        style={{
          fontSize: bombFx.digitSize * scale,
          lineHeight: bombFx.digitSize * 1.15 * scale,
        }}
      >
        {String(n)}
      </GameText>
    </Animated.View>
  );
}

function useDiscStyle() {
  const scale = useScale();
  const d = BOMB_TOKEN.size * scale;
  return {
    width: d,
    height: d,
    borderRadius: d / 2,
    backgroundColor: color.ui.surface,
    boxShadow: `0px 0px ${8 * scale}px ${GLOW}`,
  };
}

/** The burning token: the ring, spark, digits, pulse and halo all read one time left value. */
function BurningToken({
  explodesAt,
  fuseMs,
  clock,
}: {
  explodesAt: number;
  fuseMs: number;
  clock: MatchClock;
}) {
  const reduced = useMotion().reduced;
  const disc = useDiscStyle();
  // One flip per fuse (never per frame): the digits mount once the fuse turns urgent.
  const [urgentShown, setUrgentShown] = useState(false);
  const flipped = useSharedValue(false);
  const onUrgent = useCallback(() => setUrgentShown(true), []);
  const left = useTimeLeft(explodesAt, fuseMs, clock, (ms) => {
    'worklet';
    if (!flipped.get() && bombUrgent(ms)) {
      flipped.set(true);
      scheduleOnRN(onUrgent);
    }
  });
  const pulse = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + bombFx.pulseScale * bombPulse(left.get(), reduced) }],
  }));
  const halo = useAnimatedStyle(() => ({ opacity: haloLevel(left.get(), reduced) }));
  return (
    <>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.halo, { borderRadius: disc.borderRadius }, halo]}
      />
      <Animated.View testID="bomb-token" style={[disc, pulse]}>
        <FuseRing left={left} fuseMs={fuseMs} />
        <Glyph left={left} />
        <Spark left={left} fuseMs={fuseMs} />
        {urgentShown && (
          <View testID="bomb-digits" pointerEvents="none" style={StyleSheet.absoluteFill}>
            {DIGITS.map((n) => (
              <Digit key={n} n={n} left={left} />
            ))}
          </View>
        )}
      </Animated.View>
    </>
  );
}

/** The lighting beat: full and still. */
function StillToken({ fuseMs }: { fuseMs: number }) {
  const disc = useDiscStyle();
  return (
    <View testID="bomb-token" style={disc}>
      <FuseRing left={null} fuseMs={fuseMs} />
      <Glyph left={null} />
    </View>
  );
}

/**
 * Hidden while a flight to this chip is in the air, then popped in as it lands (AC-10). A token
 * that mounts with no flight shows at once.
 */
function useLanding(seat: number) {
  const motion = useMotion();
  const flying = useFlyingTo(seat);
  const shown = useSharedValue(flying ? 0 : 1);
  const pop = useSharedValue(1);
  const wasFlying = useRef(flying);
  useEffect(() => {
    if (flying) {
      shown.set(0);
    } else if (wasFlying.current) {
      shown.set(1);
      pop.set(
        withSequence(
          withTiming(bombFx.landPop, { duration: 0 }),
          animateTo(1, motion.spring('snappy')),
        ),
      );
    }
    wasFlying.current = flying;
  }, [flying, motion, shown, pop]);
  return useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: [{ scale: pop.get() }],
  }));
}

/**
 * The token on a chip (AC-10). `seat` names the outer view (`bomb-token-<seat>`); the inner view
 * is `bomb-token`. Hidden from screen readers: the chip's label says who holds it.
 */
export function BombToken({ bomb, seat }: { bomb: ChipBomb; seat: string }) {
  const scale = useScale();
  const clock = useMatchStore((s) => s.clock);
  const seatNo = Number.parseInt(seat, 10);
  const landing = useLanding(seatNo);
  const d = BOMB_TOKEN.size * scale;
  // Spec 0013 AC-8: one bomb at a time, so one key.
  const { setNode: spotRef, onLayout: spotLayout } = useSpotlightTarget('bomb-token');
  // The chip's own size, so the flight and the blast aim at this token's real spot.
  const onChipLayout = (e: LayoutChangeEvent) => {
    if (Number.isNaN(seatNo)) return;
    const { width, height } = e.nativeEvent.layout;
    recordChipSize(seatNo, { w: width / scale, h: height / scale });
  };
  return (
    <>
      <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={onChipLayout} />
      <View
        ref={spotRef}
        onLayout={spotLayout}
        collapsable={false}
        pointerEvents="none"
        testID={`bomb-token-${seat}`}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[
          styles.abs,
          { width: d, height: d, right: BOMB_TOKEN.right * scale, top: BOMB_TOKEN.top * scale },
        ]}
      >
        <Animated.View style={[StyleSheet.absoluteFill, landing]}>
          {bomb.explodesAt !== null && clock !== null ? (
            <BurningToken
              key={bomb.explodesAt}
              explodesAt={bomb.explodesAt}
              fuseMs={bomb.fuseMs}
              clock={clock}
            />
          ) : (
            <StillToken fuseMs={bomb.fuseMs} />
          )}
        </Animated.View>
      </View>
    </>
  );
}

// ---------------------------------------------------------------------------
// Your heat glow and the 5 second warning

/** AC-13: "Bomb, 5 seconds" once per hold, politely, only with a screen reader on. */
export function warnOnce(runner: Pick<MatchRunner, 'markBombWarned'>): void {
  const { bombWarned, view } = matchStore.getState();
  if (bombWarned || view?.bomb?.holder !== 0) return;
  runner.markBombWarned();
  if (!screenReaderOn()) return;
  AccessibilityInfo.announceForAccessibilityWithOptions(names.bomb.warning, {
    queue: true,
    priority: 'low',
  });
}

function useHeatBox() {
  const scale = useScale();
  return {
    left: BOMB_HEAT.x * scale,
    top: BOMB_HEAT.y * scale,
    width: BOMB_HEAT.width * scale,
    height: BOMB_HEAT.height * scale,
    backgroundImage: `linear-gradient(to top, ${GLOW} 0%, transparent 100%)`,
  };
}

/**
 * Your burning fuse: the heat glow pulses quicker as it burns (steady and rising under Reduce
 * Motion), and the warning fires as it crosses `BOMB_DIGITS_MS`, all in active time.
 */
function BurningHeat({
  explodesAt,
  fuseMs,
  clock,
  runner,
}: {
  explodesAt: number;
  fuseMs: number;
  clock: MatchClock;
  runner: MatchRunner;
}) {
  const box = useHeatBox();
  const reduced = useMotion().reduced;
  const crossed = useSharedValue(false);
  const phase = useSharedValue(0);
  const prevLeft = useSharedValue(-1);
  const onCross = useCallback(() => warnOnce(runner), [runner]);
  const left = useTimeLeft(explodesAt, fuseMs, clock, (ms) => {
    'worklet';
    if (!crossed.get() && bombUrgent(ms)) {
      crossed.set(true);
      scheduleOnRN(onCross);
    }
    // Advance the pulse by the active time that passed, at the period for this much fuse left.
    const prev = prevLeft.get();
    if (prev > ms) phase.set((phase.get() + (prev - ms) / heatPeriod(ms, fuseMs)) % 1);
    prevLeft.set(ms);
  });
  const style = useAnimatedStyle(() => ({
    opacity:
      bombFx.heatOpacity * (reduced ? heatSteady(left.get(), fuseMs) : heatLevel(phase.get())),
  }));
  return (
    <Animated.View
      testID="bomb-heat"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.abs, box, style]}
    />
  );
}

/** Your heat glow (AC-12) while `view.bomb.holder` is you; gone the frame the bomb leaves you. */
export function BombHeat({ runner }: { runner: MatchRunner }) {
  const box = useHeatBox();
  const bomb = useMatchStore((s) =>
    s.status !== 'over' && s.status !== 'error' && s.view?.bomb?.holder === 0 ? s.view.bomb : null,
  );
  const clock = useMatchStore((s) => s.clock);
  if (!bomb) return null;
  if (bomb.explodesAt !== null && clock !== null) {
    return (
      <BurningHeat
        key={bomb.explodesAt}
        explodesAt={bomb.explodesAt}
        fuseMs={bomb.fuseMs}
        clock={clock}
        runner={runner}
      />
    );
  }
  // The lighting beat: a steady glow at its floor until the fuse starts.
  return (
    <View
      testID="bomb-heat"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.abs, box, { opacity: bombFx.heatOpacity * bombFx.heatFloor }]}
    />
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  center: { alignItems: 'center', justifyContent: 'center' },
  spark: { position: 'absolute', left: 0, top: 0 },
  halo: { backgroundColor: GLOW, transform: [{ scale: 1.6 }] },
});
