/**
 * Neon dust drifting up the table: `budget` sprites in one Atlas draw call (promoted from the
 * render spike, which stays until its own Android check). Budget 0 renders nothing, which is
 * what `useEffects()` gives under Reduce Motion. The sprite is painted once on a CPU surface,
 * the path the spike proved on the iPhone 11.
 */
import {
  Atlas,
  Canvas,
  rect,
  Skia,
  useRSXformBuffer,
  type SkImage,
} from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { PixelRatio, StyleSheet, useWindowDimensions } from 'react-native';
import { useFrameCallback, useSharedValue } from 'react-native-reanimated';

import { color } from '@/ui/theme';

const SPRITE = 16;

/** Cheap deterministic hash in [0, 1), so particles look random but need no stored arrays. */
function hash01(n: number): number {
  'worklet';
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

let cachedSprite: SkImage | null | undefined;

/** The shared particle sprite (`SPRITE` design points wide), painted once and cached. */
export const PARTICLE_SPRITE = SPRITE;

export function particleSprite(): SkImage | null {
  if (cachedSprite !== undefined) return cachedSprite;
  const px = Math.ceil(SPRITE * PixelRatio.get());
  const surface = Skia.Surface.Make(px, px);
  if (!surface) return (cachedSprite = null);
  const canvas = surface.getCanvas();
  canvas.scale(px / SPRITE, px / SPRITE);
  const halo = Skia.Paint();
  halo.setAntiAlias(true);
  halo.setColor(Skia.Color(color.card.b.base));
  halo.setAlphaf(0.35);
  canvas.drawCircle(SPRITE / 2, SPRITE / 2, SPRITE / 2 - 1, halo);
  const core = Skia.Paint();
  core.setAntiAlias(true);
  core.setColor(Skia.Color(color.ui.ink));
  canvas.drawCircle(SPRITE / 2, SPRITE / 2, SPRITE / 5, core);
  surface.flush();
  return (cachedSprite = surface.makeImageSnapshot().makeNonTextureImage());
}

function Particles({ budget }: { budget: number }) {
  const { width, height } = useWindowDimensions();
  const texture = useMemo(() => particleSprite(), []);
  const time = useSharedValue(0);

  useFrameCallback((frame) => {
    'worklet';
    time.set(frame.timeSinceFirstFrame / 1000);
  });

  const texPx = texture?.width() ?? SPRITE;
  const pxScale = SPRITE / texPx;
  const sprites = useMemo(
    () => Array.from({ length: budget }, () => rect(0, 0, texPx, texPx)),
    [budget, texPx],
  );

  const transforms = useRSXformBuffer(budget, (xf, i) => {
    'worklet';
    const t = time.get();
    const speed = 18 + hash01(i + 1) * 70; // points per second, drifting up
    const travel = height + SPRITE * 2;
    const y = height - ((t * speed + hash01(i + 2) * travel) % travel);
    const sway = Math.sin(t * (0.6 + hash01(i + 3)) + i) * 14;
    const x = hash01(i + 4) * width + sway;
    const s = 0.5 + hash01(i + 5) * 0.9;
    xf.set(s * pxScale, 0, x - (SPRITE * s) / 2, y - (SPRITE * s) / 2);
  });

  if (!texture) return null;
  return (
    <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
      <Atlas image={texture} sprites={sprites} transforms={transforms} />
    </Canvas>
  );
}

export function ParticleLayer({ budget }: { budget: number }) {
  if (budget <= 0) return null;
  // A new budget (tier change) remounts, because the transform buffer has a fixed length.
  return <Particles key={budget} budget={budget} />;
}
