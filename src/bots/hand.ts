// Small hand helpers shared by the starter bot and the personalities.

import { cardOf, COLORS } from '../engine';
import type { CardId, Color } from '../engine';

/** The color the hand holds most, ties to the first in `COLORS` order; null if none is colored. */
export function mostHeldColor(hand: readonly CardId[]): Color | null {
  const counts = new Map<Color, number>();
  for (const id of hand) {
    const color = cardOf(id).color;
    if (color !== null) counts.set(color, (counts.get(color) ?? 0) + 1);
  }
  let best: Color | null = null;
  let bestCount = 0;
  for (const color of COLORS) {
    const count = counts.get(color) ?? 0;
    if (count > bestCount) {
      best = color;
      bestCount = count;
    }
  }
  return best;
}
