/**
 * Slam-In on the table (spec 0009 AC-12, AC-13).
 *
 * - The window ring: a thin rounded ring outside the active color ring around the discard that
 *   drains from `opensAt` to `closesAt`. It is quiet on every window, and bright and pulsing in
 *   your twin's color when you hold the twin. Its progress is computed every frame on the UI
 *   thread from the runner's clock (origin, paused total, offset), so it freezes on pause. Under
 *   Reduce Motion it still drains, with no pulse.
 * - The shockwave: when a slam wins, a ring bursts out of the discard with a few sparks, at the
 *   `slamWon` event's offset. Sparks follow the particle budget; under Reduce Motion the ring is
 *   a short fade in place.
 *
 * Every frame runs on the UI thread; React only mounts and unmounts.
 */
import { Canvas, Circle, Path, Skia } from '@shopify/react-native-skia';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  cancelAnimation,
  useFrameCallback,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { cardOf, type CardId } from '@/engine';
import type { MatchRunner } from '@/match/runner';
import { PILES, RING } from '@/render/table/layout';
import { useMatchStore, type MatchClock } from '@/stores/matchStore';
import { color, radius, size, slamFx, useMotion, useScale } from '@/ui/theme';

import { useEffects } from './effects';
import { BURST_LIFE_S, ParticleBurst } from './WinBurst';

const MD = size.card.md;
/** The ring's distance past the card: outside the active color ring. */
const PAD = RING.gap + RING.stroke + slamFx.ringGap;

/** Where a window ring sits, in design units: a rounded rect around the discard. */
export function ringBox(): { x: number; y: number; w: number; h: number; r: number } {
  return {
    x: PILES.discard.x - MD.width / 2 - PAD,
    y: PILES.discard.y - MD.height / 2 - PAD,
    w: MD.width + PAD * 2,
    h: MD.height + PAD * 2,
    r: radius.card.md + PAD,
  };
}

/**
 * The share of the window left (1 at `opensAt`, 0 at `closesAt`) at a UI thread time, using the
 * runner's clock; frozen at the pause while paused. Pure, so it runs on either thread.
 */
export function ringLeft(
  uiNowMs: number,
  clock: MatchClock,
  opensAt: number,
  closesAt: number,
): number {
  'worklet';
  const wall = clock.pausedAtMs ?? uiNowMs + clock.offsetMs;
  const active = wall - clock.originMs - clock.pausedTotalMs;
  const span = Math.max(1, closesAt - opensAt);
  return Math.min(1, Math.max(0, 1 - (active - opensAt) / span));
}

function WindowRing({
  opensAt,
  closesAt,
  clock,
  twin,
}: {
  opensAt: number;
  closesAt: number;
  clock: MatchClock;
  twin: CardId | null;
}) {
  const scale = useScale();
  const motion = useMotion();
  const clockSV = useSharedValue(clock);
  const left = useSharedValue(1);
  const glow = useSharedValue<number>(twin === null ? slamFx.quietOpacity : slamFx.loudPulse[1]);

  useEffect(() => {
    clockSV.set(clock);
  }, [clock, clockSV]);

  useFrameCallback(() => {
    'worklet';
    left.set(ringLeft(performance.now(), clockSV.get(), opensAt, closesAt));
  });

  useEffect(() => {
    if (twin === null || motion.reduced) return;
    const half = { ...motion.timing('base'), duration: slamFx.pulseMs };
    glow.set(
      withRepeat(
        withSequence(withTiming(slamFx.loudPulse[0], half), withTiming(slamFx.loudPulse[1], half)),
        -1,
      ),
    );
    return () => cancelAnimation(glow);
  }, [twin, motion, glow]);

  const box = ringBox();
  const stroke = (twin === null ? slamFx.ringStroke[0] : slamFx.ringStroke[1]) * scale;
  const path = useMemo(() => {
    const builder = Skia.PathBuilder.Make();
    const inset = stroke / 2;
    builder.addRRect(
      Skia.RRectXY(
        Skia.XYWHRect(inset, inset, box.w * scale - stroke, box.h * scale - stroke),
        box.r * scale,
        box.r * scale,
      ),
    );
    return builder.detach();
  }, [box.w, box.h, box.r, scale, stroke]);
  const twinColor = twin === null ? null : cardOf(twin).color;
  const tint = twinColor ? color.card[twinColor].base : color.ui.ink;

  return (
    <View
      testID="slam-ring"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[
        styles.abs,
        { left: box.x * scale, top: box.y * scale, width: box.w * scale, height: box.h * scale },
      ]}
    >
      <Canvas style={StyleSheet.absoluteFill}>
        <Path
          path={path}
          style="stroke"
          strokeWidth={stroke}
          strokeCap="round"
          color={tint}
          opacity={glow}
          start={0}
          end={left}
        />
      </Canvas>
    </View>
  );
}

/** The ring that bursts out of the discard when a slam wins. */
function Shockwave({ particles }: { particles: number }) {
  const scale = useScale();
  const motion = useMotion();
  const base = (MD.height / 2) * scale;
  const r = useSharedValue(base);
  const fade = useSharedValue(1);

  useEffect(() => {
    const life = { ...motion.timing('hero'), duration: slamFx.snapMs * 2 };
    // Reduce Motion: no burst outward, only a short fade in place.
    if (!motion.reduced) r.set(withTiming(base + slamFx.shockReach * scale, life));
    fade.set(withTiming(0, life));
  }, [motion, r, fade, base, scale]);

  const cx = PILES.discard.x * scale;
  const cy = PILES.discard.y * scale;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} testID="slam-shockwave">
      <Canvas style={StyleSheet.absoluteFill}>
        <Circle
          cx={cx}
          cy={cy}
          r={r}
          style="stroke"
          strokeWidth={3 * scale}
          color={color.ui.ink}
          opacity={fade}
        />
      </Canvas>
      {particles > 0 && <ParticleBurst count={particles} x={cx} y={cy} scale={scale} />}
    </View>
  );
}

/** The window ring for the open window, and a shockwave per winning slam. */
export function SlamFx({ runner }: { runner: MatchRunner }) {
  const slam = useMatchStore((s) => s.slam);
  const clock = useMatchStore((s) => s.clock);
  const fx = useEffects();
  const [waves, setWaves] = useState<number[]>([]);
  const nextKey = useRef(0);

  useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const later = (ms: number, fn: () => void) => {
      const handle = setTimeout(() => {
        timers.delete(handle);
        fn();
      }, ms);
      timers.add(handle);
    };
    const unsubscribe = runner.subscribe((batch) => {
      let offset = 0;
      batch.events.forEach((event, i) => {
        if (event.type === 'slamWon') {
          later(offset, () => {
            const key = ++nextKey.current;
            setWaves((list) => [...list, key]);
            later(BURST_LIFE_S * 1000, () => setWaves((list) => list.filter((k) => k !== key)));
          });
        }
        offset += batch.durations[i] ?? 0;
      });
    });
    return () => {
      unsubscribe();
      for (const handle of timers) clearTimeout(handle);
    };
  }, [runner]);

  const particles = Math.round(fx.particleBudget * slamFx.shockShare);
  return (
    <>
      {slam?.open && clock && (
        <WindowRing
          key={slam.opensAt}
          opensAt={slam.opensAt}
          closesAt={slam.closesAt}
          clock={clock}
          twin={slam.mine === 'none' || slam.mine === 'claimed' ? slam.twin : null}
        />
      )}
      {waves.map((key) => (
        <Shockwave key={key} particles={particles} />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
});
