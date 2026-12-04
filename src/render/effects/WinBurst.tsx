/**
 * The win burst (spec 0004, AC-13): neon sparks thrown out from the discard once, falling and
 * shrinking away over `BURST_LIFE_S`. One Skia Atlas draw call with the shared particle sprite,
 * moved on the UI thread. The count comes from the effects budget, so Reduce Motion (budget 0)
 * draws nothing and the low tier draws fewer.
 */
import { Atlas, Canvas, rect, useRSXformBuffer } from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { useFrameCallback, useSharedValue } from 'react-native-reanimated';

import { PARTICLE_SPRITE, particleSprite } from './ParticleLayer';

/** Seconds a spark lives. */
export const BURST_LIFE_S = 1.4;
/** Most sparks in one burst, before the effects budget trims it. */
export const BURST_MAX = 140;

function hash01(n: number): number {
  'worklet';
  const s = Math.sin(n * 91.7 + 47.3) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * `count` sparks from (`x`, `y`) in points, over `BURST_LIFE_S`. Chains reuse it (spec 0007,
 * AC-14); the caller unmounts it once the sparks are gone.
 */
export function ParticleBurst({
  count,
  x,
  y,
  scale,
}: {
  count: number;
  x: number;
  y: number;
  scale: number;
}) {
  const texture = useMemo(() => particleSprite(), []);
  const time = useSharedValue(0);

  useFrameCallback((frame) => {
    'worklet';
    time.set(frame.timeSinceFirstFrame / 1000);
  });

  const texPx = texture?.width() ?? PARTICLE_SPRITE;
  const pxScale = PARTICLE_SPRITE / texPx;
  const sprites = useMemo(
    () => Array.from({ length: count }, () => rect(0, 0, texPx, texPx)),
    [count, texPx],
  );

  const transforms = useRSXformBuffer(count, (xf, i) => {
    'worklet';
    const t = Math.min(time.get(), BURST_LIFE_S);
    const life = t / BURST_LIFE_S;
    const angle = hash01(i + 1) * Math.PI * 2;
    const speed = (140 + hash01(i + 2) * 360) * scale;
    const gravity = 420 * scale;
    // Sparks slow down as they fly (ease out), then gravity pulls them down.
    const travel = speed * t * (1 - life * 0.45);
    const px = x + Math.cos(angle) * travel;
    const py = y + Math.sin(angle) * travel + 0.5 * gravity * t * t;
    const size = (0.6 + hash01(i + 3) * 1.1) * (1 - life) * scale;
    xf.set(size * pxScale, 0, px - (PARTICLE_SPRITE * size) / 2, py - (PARTICLE_SPRITE * size) / 2);
  });

  if (!texture) return null;
  return (
    <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
      <Atlas image={texture} sprites={sprites} transforms={transforms} />
    </Canvas>
  );
}

/** A burst from (`x`, `y`) in points. `budget` is `useEffects().particleBudget`. */
export function WinBurst({
  budget,
  x,
  y,
  scale,
}: {
  budget: number;
  x: number;
  y: number;
  scale: number;
}) {
  const count = Math.min(BURST_MAX, budget);
  if (count <= 0) return null;
  return <ParticleBurst count={count} x={x} y={y} scale={scale} />;
}
