/**
 * Match table layout (spec 0004, Layout zones). Pure functions in design units (the 390 × 844
 * space): callers multiply by `useScale()`. Every point is a card's center. Starting values,
 * tuned in the gallery and on device.
 */
import { cardOf, COLORS, type CardId } from '@/engine';
import { hand as handTokens, size } from '@/ui/theme';

export interface Point {
  x: number;
  y: number;
}

export interface Slot extends Point {
  /** Degrees, for the fan. */
  rotate: number;
}

export const TABLE = { width: 390, height: 844 } as const;

const MD = size.card.md;
const SM = size.card.sm;

/** `sm` cards fly as scaled `md` cards, so flights and piles share one size. */
export const SM_SCALE = SM.width / MD.width;

export const PILES = {
  draw: { x: 140, y: 390 },
  discard: { x: 250, y: 390 },
} as const satisfies Record<string, Point>;

/** The Keep button sits under the draw pile. */
export const KEEP = { x: PILES.draw.x, y: 476 } as const satisfies Point;

/** Your own chip (bottom left) and the BLITZ! button (bottom right), in the action row. */
export const ACTION_ROW = { top: 528, side: 16 } as const;

/** Color picker buttons fan around the discard on the diagonals. */
export const PICKER = { radius: 92, button: 56 } as const;

const HAND = { y: 724, side: 12, gap: 6, maxAngle: 12, arc: 10 } as const;

/** Each opponent's fan center, by seat (index 0, your seat, is unused). */
export function opponentAnchors(seats: number): Point[] {
  const you = { x: TABLE.width / 2, y: HAND.y };
  if (seats === 2) return [you, { x: 195, y: 118 }];
  if (seats === 3) return [you, { x: 104, y: 128 }, { x: 286, y: 128 }];
  return [you, { x: 72, y: 136 }, { x: 195, y: 112 }, { x: 318, y: 136 }];
}

/** Where a seat's cards fly from and to: its fan, or your hand's center for seat 0. */
export function seatAnchor(seats: number, seat: number): Point {
  return opponentAnchors(seats)[seat] ?? { x: TABLE.width / 2, y: TABLE.height / 2 };
}

/** One fanned row (AC-3, Release 1: the two row split arrives with build task 4). */
export function handSlots(count: number): Slot[] {
  if (count <= 0) return [];
  const usable = TABLE.width - HAND.side * 2 - MD.width;
  const step = count === 1 ? 0 : Math.min(MD.width + HAND.gap, usable / (count - 1));
  const mid = (count - 1) / 2;
  const spread = Math.min(1, count / 6);
  return Array.from({ length: count }, (_, i) => {
    const t = mid === 0 ? 0 : (i - mid) / mid;
    return {
      x: TABLE.width / 2 + (i - mid) * step,
      y: HAND.y + t * t * HAND.arc * spread,
      rotate: t * Math.min(HAND.maxAngle, count * 1.5),
    };
  });
}

/** The strip each card keeps visible, so tests can hold it to `hand.minStrip`. */
export function handStrip(count: number): number {
  if (count <= 1) return MD.width;
  const usable = TABLE.width - HAND.side * 2 - MD.width;
  return Math.min(MD.width, usable / (count - 1));
}

export const HAND_ROW_MAX = handTokens.rowMax;

const FACE_RANK: Record<string, number> = { skip: 10, reverse: 11, draw2: 12 };
const WILD_RANK: Record<string, number> = { wild: 0, wild4: 1, bomb: 2 };

function sortKey(id: CardId): number {
  const card = cardOf(id);
  if (card.color === null) return 1000 + (WILD_RANK[String(card.face)] ?? 9);
  const face = typeof card.face === 'number' ? card.face : (FACE_RANK[card.face] ?? 13);
  return COLORS.indexOf(card.color) * 100 + face;
}

/**
 * Display order (spec 0004, Value sourcing: hand cards): by color in `COLORS` order, numbers
 * ascending then Block, Flip and +2, then Prism and Prism +4. Ties keep id order.
 */
export function sortHand(ids: readonly CardId[]): CardId[] {
  return [...ids].sort((a, b) => sortKey(a) - sortKey(b) || a - b);
}

/** The picker button centers, in `COLORS` order. */
export function pickerPoints(): Point[] {
  const d = PICKER.radius * Math.SQRT1_2;
  const { x, y } = PILES.discard;
  return [
    { x: x - d, y: y - d },
    { x: x + d, y: y - d },
    { x: x + d, y: y + d },
    { x: x - d, y: y + d },
  ];
}
