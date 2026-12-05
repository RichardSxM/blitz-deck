/**
 * The bomb's blast (spec 0011 AC-14), at the holder's token spot, at the `bombExploded` event's
 * offset, beside play (nothing waits for it):
 *
 * - a burst of sparks (`WinBurst`, `bombFx.burstShare` of the tier's `particleBudget`) and a
 *   shockwave ring in `color.bomb.glow`, both in one Skia canvas;
 * - a white flash over the table, peaking at `bombFx.flashOpacity` and gone within
 *   `bombFx.flashMs` (one flash per blast, so never more than 3 a second);
 * - a table shake of `bombFx.shakePx` over `bombFx.shakeMs`, only when the tier's `screenShake`
 *   is on. The match screen owns the shared value and applies it to the table.
 *
 * Reduce Motion drops the shake, the flash, the sparks and the ring, and shows a static burst
 * glyph that fades in place. The "BOOM! +n" callout is `Callouts`' job. Every frame runs on the
 * UI thread; React only spawns and removes.
 */
import { Canvas, Circle } from '@shopify/react-native-skia';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Polygon } from 'react-native-svg';

import type { MatchRunner } from '@/match/runner';
import { bombMoments, bombSpot } from '@/render/table/bombSpot';
import type { Point } from '@/render/table/layout';
import { bombFx, color, neutral, useMotion, useScale } from '@/ui/theme';

import { useEffects } from './effects';
import { BURST_LIFE_S, WinBurst } from './WinBurst';

interface Blast {
  key: number;
  at: Point;
}

/** How long a blast stays mounted. */
export const BLAST_LIFE_MS = Math.max(BURST_LIFE_S * 1000, bombFx.shockMs, bombFx.burstGlyphMs);

/** The table shake's offsets, in design units: a few fast swings that settle back to 0. */
export const SHAKE_STEPS = [1, -1, 0.6, -0.35, 0].map((k) => k * bombFx.shakePx);

/** The burst glyph's points: an 8 spike star of `outer` radius around (`c`, `c`). */
export function burstPoints(c: number, outer: number, inner: number, spikes = 8): string {
  const pts: string[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI * i) / spikes - Math.PI / 2;
    pts.push(`${(c + r * Math.cos(a)).toFixed(2)},${(c + r * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
}

function Shockwave({ at }: { at: Point }) {
  const scale = useScale();
  const base = (bombFx.tokenSize / 2) * scale;
  const r = useSharedValue(base);
  const fade = useSharedValue(1);
  useEffect(() => {
    const life = { duration: bombFx.shockMs, easing: Easing.out(Easing.cubic) };
    r.set(withTiming(base + bombFx.shockReach * scale, life));
    fade.set(withTiming(0, life));
  }, [r, fade, base, scale]);
  return (
    <Canvas style={StyleSheet.absoluteFill}>
      <Circle
        cx={at.x * scale}
        cy={at.y * scale}
        r={r}
        style="stroke"
        strokeWidth={bombFx.shockStroke * scale}
        color={color.bomb.glow}
        opacity={fade}
      />
    </Canvas>
  );
}

function Flash() {
  const o = useSharedValue(0);
  useEffect(() => {
    const rise = Math.round(bombFx.flashMs * 0.25);
    o.set(
      withSequence(
        withTiming(bombFx.flashOpacity, { duration: rise }),
        withTiming(0, { duration: bombFx.flashMs - rise }),
      ),
    );
  }, [o]);
  const style = useAnimatedStyle(() => ({ opacity: o.get() }));
  return (
    <Animated.View
      testID="bomb-flash"
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: neutral.white }, style]}
    />
  );
}

/** Reduce Motion: a still burst glyph at the holder that fades. */
function BurstGlyph({ at }: { at: Point }) {
  const scale = useScale();
  const o = useSharedValue(1);
  useEffect(() => {
    o.set(withTiming(0, { duration: bombFx.burstGlyphMs, easing: Easing.in(Easing.quad) }));
  }, [o]);
  const style = useAnimatedStyle(() => ({ opacity: o.get() }));
  const s = bombFx.burstGlyphSize * scale;
  return (
    <Animated.View
      testID="bomb-burst-glyph"
      pointerEvents="none"
      style={[
        styles.abs,
        { left: at.x * scale - s / 2, top: at.y * scale - s / 2, width: s, height: s },
        style,
      ]}
    >
      <Svg width={s} height={s}>
        <Polygon
          points={burstPoints(s / 2, s / 2, s / 4)}
          fill={color.bomb.glow}
          stroke={color.bomb.core}
          strokeWidth={2 * scale}
          strokeLinejoin="round"
        />
      </Svg>
    </Animated.View>
  );
}

function BlastAt({ at, sparks, reduced }: { at: Point; sparks: number; reduced: boolean }) {
  const scale = useScale();
  if (reduced) return <BurstGlyph at={at} />;
  return (
    <>
      <Flash />
      <Shockwave at={at} />
      <WinBurst budget={sparks} x={at.x * scale} y={at.y * scale} scale={scale} />
    </>
  );
}

export function BombBlast({
  runner,
  shake,
}: {
  runner: MatchRunner;
  /** The table's shake offset in design units, applied by the match screen. */
  shake: SharedValue<number>;
}) {
  const motion = useMotion();
  const fx = useEffects();
  const [blasts, setBlasts] = useState<Blast[]>([]);
  const live = useRef({ screenShake: fx.screenShake });
  const generation = useRef(-1);
  const nextKey = useRef(0);

  useEffect(() => {
    live.current = { screenShake: fx.screenShake };
  }, [fx.screenShake]);

  useEffect(() => {
    const pending = new Set<ReturnType<typeof setTimeout>>();
    const later = (ms: number, fn: () => void) => {
      const handle = setTimeout(() => {
        pending.delete(handle);
        fn();
      }, ms);
      pending.add(handle);
    };
    const unsubscribe = runner.subscribe((batch) => {
      if (batch.generation !== generation.current) {
        generation.current = batch.generation;
        for (const handle of pending) clearTimeout(handle);
        pending.clear();
        setBlasts([]);
      }
      const seats = batch.view.seats.length;
      for (const m of bombMoments(batch)) {
        if (m.kind !== 'blast') continue;
        later(m.delayMs, () => {
          const key = ++nextKey.current;
          setBlasts((list) => [...list, { key, at: bombSpot(seats, m.holder) }]);
          if (live.current.screenShake) {
            const step = bombFx.shakeMs / SHAKE_STEPS.length;
            shake.set(withSequence(...SHAKE_STEPS.map((x) => withTiming(x, { duration: step }))));
          }
          later(BLAST_LIFE_MS, () => setBlasts((list) => list.filter((b) => b.key !== key)));
        });
      }
    });
    return () => {
      unsubscribe();
      for (const handle of pending) clearTimeout(handle);
      pending.clear();
    };
  }, [runner, shake]);

  const sparks = Math.round(fx.particleBudget * bombFx.burstShare);
  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      testID="bomb-blast-layer"
      // Decoration: the callout and the spoken line carry the meaning.
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {blasts.map((b) => (
        <View key={b.key} testID="bomb-blast" style={StyleSheet.absoluteFill}>
          <BlastAt at={b.at} sparks={sparks} reduced={motion.reduced} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
});
