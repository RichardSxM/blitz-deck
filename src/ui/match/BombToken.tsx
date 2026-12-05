/**
 * The Hot Potato Bomb on the table (spec 0011 AC-10 to AC-13).
 *
 * - `BombToken`: the lit bomb sits above the holder's chip's top right corner, clear of the clock
 *   ring, the stack alert ring and the frozen and shielded marks. The Bomb glyph inside a fuse
 *   ring that burns from full to empty over `fuseMs`; full and still while `explodesAt` is null
 *   (the lighting beat). In the last `BOMB_DIGITS_MS` big digits 5 to 1 show on the token, and at
 *   0 (the blast tick still pending) they hide, so 0 never shows. `PlayerChip` draws it.
 * - `BombHeat`: while you hold the bomb, a heat glow rises from the bottom of your hand zone up to
 *   its top edge, behind your cards. With a screen reader on you hear "Bomb, 5 seconds" once per
 *   hold as the fuse crosses `BOMB_DIGITS_MS`.
 *
 * Time left comes from the runner's `MatchClock` through `activeLeft` every frame on the UI thread,
 * so the fuse, the digits and the warning freeze on pause, and React state never drives a frame.
 * The digits are stacked labels whose opacity a worklet drives. Nothing is drawn at the discard.
 */
import { useCallback, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { BOMB_DIGITS_MS } from '@/match/budget';
import type { MatchRunner } from '@/match/runner';
import { CARD_ICON_VIEWBOX, cardIcons } from '@/render/cards/icons';
import { BOMB_HEAT, BOMB_TOKEN } from '@/render/table/layout';
import { screenReaderOn } from '@/services/screenReader';
import { matchStore, useMatchStore, type MatchClock } from '@/stores/matchStore';
import { GameText } from '@/ui/GameText';
import { bombFx, color, names, useScale } from '@/ui/theme';

import { useTimeLeft } from './useTimeLeft';

const DIGITS = [5, 4, 3, 2, 1] as const;
const GLOW = color.bomb.glow;
const CORE = color.bomb.core;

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

/** "1 second" or "N seconds", for the spoken bomb lines. */
export function secondsWords(s: number): string {
  return `${s} ${s === 1 ? 'second' : 'seconds'}`;
}

// ---------------------------------------------------------------------------
// The token

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

function FuseRing({ left, fuseMs }: { left: SharedValue<number> | null; fuseMs: number }) {
  const scale = useScale();
  const d = BOMB_TOKEN.size * scale;
  const stroke = bombFx.fuseStroke * scale;
  const r = (d - stroke) / 2;
  const perimeter = 2 * Math.PI * r;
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

/** The burning token: the fuse ring and the digits read one time left shared value. */
function BurningToken({
  explodesAt,
  fuseMs,
  clock,
}: {
  explodesAt: number;
  fuseMs: number;
  clock: MatchClock;
}) {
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
  return (
    <>
      <FuseRing left={left} fuseMs={fuseMs} />
      <Glyph left={left} />
      {urgentShown && (
        <View testID="bomb-digits" pointerEvents="none" style={StyleSheet.absoluteFill}>
          {DIGITS.map((n) => (
            <Digit key={n} n={n} left={left} />
          ))}
        </View>
      )}
    </>
  );
}

/**
 * The token on a chip (AC-10). `seat` names the outer view (`bomb-token-<seat>`); the inner view
 * is `bomb-token`. Hidden from screen readers: the chip's label says who holds it.
 */
export function BombToken({ bomb, seat }: { bomb: ChipBomb; seat: string }) {
  const scale = useScale();
  const clock = useMatchStore((s) => s.clock);
  const d = BOMB_TOKEN.size * scale;
  return (
    <View
      pointerEvents="none"
      testID={`bomb-token-${seat}`}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.abs, { right: BOMB_TOKEN.right * scale, top: BOMB_TOKEN.top * scale }]}
    >
      <View
        testID="bomb-token"
        style={{
          width: d,
          height: d,
          borderRadius: d / 2,
          backgroundColor: color.ui.surface,
          boxShadow: `0px 0px ${8 * scale}px ${GLOW}`,
        }}
      >
        {bomb.explodesAt !== null && clock !== null ? (
          <BurningToken
            key={bomb.explodesAt}
            explodesAt={bomb.explodesAt}
            fuseMs={bomb.fuseMs}
            clock={clock}
          />
        ) : (
          <>
            <FuseRing left={null} fuseMs={bomb.fuseMs} />
            <Glyph left={null} />
          </>
        )}
      </View>
    </View>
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

/** Watches your burning fuse and warns as it crosses `BOMB_DIGITS_MS`, in active time. */
function FuseWatch({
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
  const crossed = useSharedValue(false);
  const onCross = useCallback(() => warnOnce(runner), [runner]);
  useTimeLeft(explodesAt, fuseMs, clock, (ms) => {
    'worklet';
    if (!crossed.get() && bombUrgent(ms)) {
      crossed.set(true);
      scheduleOnRN(onCross);
    }
  });
  return null;
}

/** Your heat glow (AC-12) while `view.bomb.holder` is you; gone the frame the bomb leaves you. */
export function BombHeat({ runner }: { runner: MatchRunner }) {
  const scale = useScale();
  const bomb = useMatchStore((s) =>
    s.status !== 'over' && s.status !== 'error' && s.view?.bomb?.holder === 0 ? s.view.bomb : null,
  );
  const clock = useMatchStore((s) => s.clock);
  if (!bomb) return null;
  return (
    <>
      <View
        testID="bomb-heat"
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[
          styles.abs,
          {
            left: BOMB_HEAT.x * scale,
            top: BOMB_HEAT.y * scale,
            width: BOMB_HEAT.width * scale,
            height: BOMB_HEAT.height * scale,
            opacity: bombFx.heatOpacity,
            backgroundImage: `linear-gradient(to top, ${GLOW} 0%, transparent 100%)`,
          },
        ]}
      />
      {bomb.explodesAt !== null && clock !== null && (
        <FuseWatch
          key={bomb.explodesAt}
          explodesAt={bomb.explodesAt}
          fuseMs={bomb.fuseMs}
          clock={clock}
          runner={runner}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  center: { alignItems: 'center', justifyContent: 'center' },
});
