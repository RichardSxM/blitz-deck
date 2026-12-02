/**
 * THROWAWAY render spike (spec 0001, "Scaffold must prove").
 * Delete or hide before Release 1 ships.
 *
 * Proves the hybrid rendering path on the reference Android device:
 *  - one Skia canvas behind the cards, drawing ~300 Atlas particles in one draw call
 *  - one draggable card as a real Reanimated view (testID, a11y label, native hit area)
 *  - a Skia glow that reads the card's shared values, so it tracks the card exactly
 * All per frame work runs on the UI thread; React state never drives frames.
 */
import {
  Atlas,
  BlurMask,
  Canvas,
  Group,
  RoundedRect,
  rect,
  Skia,
  type SkImage,
  useRSXformBuffer,
} from '@shopify/react-native-skia';
import { useMemo, useState } from 'react';
import { PixelRatio, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

const PARTICLE_COUNT = 300;
const SPRITE = 16;
const CARD_W = 96;
const CARD_H = 136;
const GLOW_PAD = 14;
const NEON = '#22E4FF';
const JANK_MS = 1000 / 60 + 4; // a frame noticeably over the 60fps budget

/** Cheap deterministic hash in [0, 1), so particles look random but need no stored arrays. */
function hash01(n: number): number {
  'worklet';
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** The particle sprite: a soft neon halo with a bright core, at device resolution. */
function makeSprite(): SkImage | null {
  const px = Math.ceil(SPRITE * PixelRatio.get());
  const surface = Skia.Surface.Make(px, px);
  if (!surface) return null;
  const canvas = surface.getCanvas();
  canvas.scale(px / SPRITE, px / SPRITE);
  const halo = Skia.Paint();
  halo.setAntiAlias(true);
  halo.setColor(Skia.Color(NEON));
  halo.setAlphaf(0.35);
  canvas.drawCircle(SPRITE / 2, SPRITE / 2, SPRITE / 2 - 1, halo);
  const core = Skia.Paint();
  core.setAntiAlias(true);
  core.setColor(Skia.Color('#F5F3FF'));
  canvas.drawCircle(SPRITE / 2, SPRITE / 2, SPRITE / 5, core);
  surface.flush();
  return surface.makeImageSnapshot().makeNonTextureImage();
}

type Stats = { fps: number; jankPct: number };

export function RenderSpike() {
  const { width, height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();

  // --- shared clock ---------------------------------------------------------
  const time = useSharedValue(0);
  const frames = useSharedValue(0);
  const janky = useSharedValue(0);
  const windowStart = useSharedValue(-1);
  const lastStamp = useSharedValue(-1);
  const [stats, setStats] = useState<Stats>({ fps: 0, jankPct: 0 });

  useFrameCallback((frame) => {
    'worklet';
    // Count each display frame once, keyed by its own timestamp. If the
    // callback ever runs more than once for the same frame (seen in Expo Go:
    // an impossible 552 fps on a 60Hz iPhone 11), the repeats are ignored.
    const stamp = frame.timestamp;
    if (stamp <= lastStamp.value) return;
    const dt = lastStamp.value < 0 ? 0 : stamp - lastStamp.value;
    lastStamp.value = stamp;
    if (windowStart.value < 0) windowStart.value = stamp;

    time.value = frame.timeSinceFirstFrame / 1000;
    frames.value += 1;
    if (dt > JANK_MS) janky.value += 1;
    const elapsed = stamp - windowStart.value;
    if (elapsed >= 1000) {
      const fps = Math.round((frames.value * 1000) / elapsed);
      const jankPct = Math.round((janky.value / Math.max(frames.value, 1)) * 1000) / 10;
      frames.value = 0;
      janky.value = 0;
      windowStart.value = stamp;
      scheduleOnRN(setStats, { fps, jankPct });
    }
  });

  // --- card position (top left corner, in screen points) -------------------
  const homeX = (width - CARD_W) / 2;
  const homeY = height * 0.62;
  const cardX = useSharedValue(homeX);
  const cardY = useSharedValue(homeY);
  const startX = useSharedValue(homeX);
  const startY = useSharedValue(homeY);
  const lifted = useSharedValue(0);

  const pan = usePanGesture({
    onBegin: () => {
      'worklet';
      startX.value = cardX.value;
      startY.value = cardY.value;
      lifted.value = withSpring(1);
    },
    onUpdate: (e) => {
      'worklet';
      cardX.value = startX.value + e.translationX;
      cardY.value = startY.value + e.translationY;
    },
    onFinalize: () => {
      'worklet';
      lifted.value = withSpring(0);
    },
  });

  const cardStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: cardX.value },
      { translateY: cardY.value },
      { scale: 1 + lifted.value * 0.08 },
      { rotateZ: `${lifted.value * -4}deg` },
    ],
  }));

  // --- Skia glow, driven by the same shared values -------------------------
  const glowX = useDerivedValue(() => cardX.value - GLOW_PAD);
  const glowY = useDerivedValue(() => cardY.value - GLOW_PAD);
  const glowBlur = useDerivedValue(() => 18 + lifted.value * 14);
  const glowOpacity = useDerivedValue(() => 0.55 + lifted.value * 0.4);

  // --- particles: one texture, one Atlas draw call -------------------------
  // Drawn once on the JS thread into a plain CPU surface. An earlier version
  // used useTexture (drawn on the UI thread's GPU context); on an iPhone 11 in
  // Expo Go that left the particles blank, so the sprite is now made the
  // simplest way Skia offers.
  const texture = useMemo(() => makeSprite(), []);

  // Sprite rects are in the texture's pixels; the transform scales them back to points.
  const texPx = texture?.width() ?? SPRITE;
  const pxScale = SPRITE / texPx;
  const sprites = useMemo(
    () => Array.from({ length: PARTICLE_COUNT }, () => rect(0, 0, texPx, texPx)),
    [texPx],
  );

  const transforms = useRSXformBuffer(PARTICLE_COUNT, (xf, i) => {
    'worklet';
    const t = reduceMotion ? 0 : time.value;
    const speed = 18 + hash01(i + 1) * 70; // points per second, drifting up
    const travel = height + SPRITE * 2;
    const y = height - ((t * speed + hash01(i + 2) * travel) % travel);
    const sway = Math.sin(t * (0.6 + hash01(i + 3)) + i) * 14;
    let x = hash01(i + 4) * width + sway;

    // Particles near the card are pushed away from it, so motion visibly reacts to the drag.
    const cx = cardX.value + CARD_W / 2;
    const cy = cardY.value + CARD_H / 2;
    const dx = x - cx;
    const dy = y - cy;
    const d2 = dx * dx + dy * dy;
    if (d2 < 140 * 140) {
      const push = (1 - Math.sqrt(d2) / 140) * 40;
      x += dx >= 0 ? push : -push;
    }

    const scale = 0.5 + hash01(i + 5) * 0.9;
    xf.set(scale * pxScale, 0, x - (SPRITE * scale) / 2, y - (SPRITE * scale) / 2);
  });

  return (
    <View style={styles.root}>
      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
        <Atlas image={texture} sprites={sprites} transforms={transforms} />
        <Group opacity={glowOpacity}>
          <RoundedRect
            x={glowX}
            y={glowY}
            width={CARD_W + GLOW_PAD * 2}
            height={CARD_H + GLOW_PAD * 2}
            r={22}
            color={NEON}
          >
            <BlurMask blur={glowBlur} style="normal" />
          </RoundedRect>
        </Group>
      </Canvas>

      <GestureDetector gesture={pan}>
        <Animated.View
          style={[styles.card, cardStyle]}
          testID="spike-card"
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Test card, drag to move"
        >
          <Text style={styles.cardRank}>7</Text>
          <Text style={styles.cardLabel}>SPIKE</Text>
        </Animated.View>
      </GestureDetector>

      <View style={styles.hud} pointerEvents="none">
        <Text style={styles.hudText} testID="spike-stats">
          {stats.fps} fps · {stats.jankPct}% janky · {PARTICLE_COUNT} particles
        </Text>
        <Text style={styles.hudHint}>
          {texture
            ? 'Drag the card for 30s and read the numbers above.'
            : 'Particle sprite failed to load.'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#07060D' },
  card: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: CARD_W,
    height: CARD_H,
    borderRadius: 12,
    backgroundColor: '#15122A',
    borderWidth: 2,
    borderColor: NEON,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardRank: { color: '#F5F3FF', fontSize: 48, fontWeight: '900' },
  cardLabel: { color: NEON, fontSize: 11, letterSpacing: 2, fontWeight: '700' },
  hud: { position: 'absolute', top: 60, left: 16, right: 16, gap: 4 },
  hudText: { color: '#F5F3FF', fontSize: 14, fontVariant: ['tabular-nums'] },
  hudHint: { color: '#8B86A8', fontSize: 12 },
});
