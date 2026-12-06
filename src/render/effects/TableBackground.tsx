/**
 * The table: a deep indigo radial gradient, a faint grid and a soft vignette, drawn in one
 * retained Skia canvas behind the cards. Colors come only from the theme (AC-12).
 * `gridShimmer` slowly breathes the grid's opacity on the UI thread (off on the low tier
 * and under Reduce Motion). `edgeFlash` (0 to 1, driven on the UI thread) ramps the vignette
 * to Hot Magenta for a 4+ card chain (spec 0007, AC-14).
 *
 * A table with baked art (spec 0015 AC-15) draws its image cover fit under the canvas instead of
 * the gradient and grid: the art fills the box and crops at the edges, so its important parts sit
 * away from them. The vignette and the edge flash still draw on top of it.
 */
import {
  Canvas,
  Group,
  Path,
  RadialGradient,
  Rect,
  Skia,
  vec,
  type SkPath,
} from '@shopify/react-native-skia';
import { Image } from 'expo-image';
import { useEffect, useMemo } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import {
  cancelAnimation,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { color, useMotion, useScale, type Theme } from '@/ui/theme';

const GRID_STEP = 32; // design units

function gridPath(width: number, height: number, step: number): SkPath {
  const builder = Skia.PathBuilder.Make();
  for (let x = (width % step) / 2; x <= width; x += step) {
    builder.moveTo(x, 0);
    builder.lineTo(x, height);
  }
  for (let y = (height % step) / 2; y <= height; y += step) {
    builder.moveTo(0, y);
    builder.lineTo(width, y);
  }
  return builder.build();
}

export function TableBackground({
  theme,
  gridShimmer,
  edgeFlash,
  width: boxWidth,
  height: boxHeight,
}: {
  theme: Theme;
  gridShimmer: boolean;
  edgeFlash?: SharedValue<number>;
  /** A smaller box than the screen (the locker's mini table, spec 0015 AC-12). */
  width?: number;
  height?: number;
}) {
  const screen = useWindowDimensions();
  const width = boxWidth ?? screen.width;
  const height = boxHeight ?? screen.height;
  const scale = useScale();
  const motion = useMotion();
  const grid = useMemo(() => gridPath(width, height, GRID_STEP * scale), [width, height, scale]);
  const gridOpacity = useSharedValue(1);
  const { image } = theme.table;
  const shimmer = gridShimmer && image === undefined;

  useEffect(() => {
    if (!shimmer) {
      cancelAnimation(gridOpacity);
      gridOpacity.set(1);
      return;
    }
    const breathe = motion.timing('hero');
    gridOpacity.set(
      withRepeat(
        withSequence(
          withTiming(0.55, { ...breathe, duration: (breathe.duration ?? 700) * 4 }),
          withTiming(1, { ...breathe, duration: (breathe.duration ?? 700) * 4 }),
        ),
        -1,
      ),
    );
    return () => cancelAnimation(gridOpacity);
  }, [shimmer, motion, gridOpacity]);

  const center = vec(width / 2, height * 0.45);
  const reach = Math.max(width, height) * 0.75;

  return (
    <>
      {image !== undefined && (
        <Image
          testID="table-art"
          source={image}
          style={[StyleSheet.absoluteFill, { backgroundColor: theme.table.bg }]}
          contentFit="cover"
          transition={0}
          accessible={false}
          pointerEvents="none"
        />
      )}
      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
        {image === undefined && (
          <>
            <Rect x={0} y={0} width={width} height={height}>
              <RadialGradient
                c={center}
                r={reach}
                colors={[theme.table.bgCenter, theme.table.bg]}
              />
            </Rect>
            <Group opacity={gridOpacity}>
              <Path path={grid} style="stroke" strokeWidth={1} color={theme.table.grid} />
            </Group>
          </>
        )}
        <Rect x={0} y={0} width={width} height={height}>
          <RadialGradient
            c={center}
            r={reach}
            colors={['transparent', 'transparent', theme.table.vignette]}
            positions={[0, 0.55, 1]}
          />
        </Rect>
        {edgeFlash && (
          <Group opacity={edgeFlash}>
            <Rect x={0} y={0} width={width} height={height}>
              <RadialGradient
                c={center}
                r={reach}
                colors={['transparent', 'transparent', color.card.a.base]}
                positions={[0, 0.55, 1]}
              />
            </Rect>
          </Group>
        )}
      </Canvas>
    </>
  );
}
