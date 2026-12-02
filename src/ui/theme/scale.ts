/**
 * Design units (spec 0001, Coordinate space): layouts are drawn in a 390 × 844 space, scaled
 * uniformly to fit inside the safe area. `useScale()` returns that factor, so a token size
 * `n` renders as `n * scale` points in views and Skia alike.
 */
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export const DESIGN_WIDTH = 390;
export const DESIGN_HEIGHT = 844;

export function designScale(width: number, height: number): number {
  if (width <= 0 || height <= 0) return 1;
  return Math.min(width / DESIGN_WIDTH, height / DESIGN_HEIGHT);
}

export function useScale(): number {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return designScale(width - insets.left - insets.right, height - insets.top - insets.bottom);
}
