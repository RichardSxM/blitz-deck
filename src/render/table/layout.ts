/**
 * Match table layout (spec 0004, Layout zones). Pure functions in design units (the 390 × 844
 * space): callers multiply by `useScale()`. Every point is a card's center. Starting values,
 * tuned in the gallery and on device.
 */
import { cardOf, COLORS, type CardId } from '@/engine';
import { bombFx, hand as handTokens, size } from '@/ui/theme';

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

/** The "Your turn" banner: a band across the table, above the piles (Layout zones). */
export const BANNER = { y: 296, height: 52 } as const;

/** Color picker buttons fan around the discard on the diagonals. */
export const PICKER = { radius: 92, button: 56 } as const;

/** The active color ring around the discard (AC-8): its gap past the card and its stroke. */
export const RING = { gap: 9, stroke: 3, symbol: 22 } as const;

/**
 * Direction arrows (AC-8): four arcs on an ellipse around both piles, on the diagonals so they
 * clear the piles, the seats and the picker. Each arc spans `sweep` degrees.
 */
export const ARROWS = {
  center: { x: (PILES.draw.x + PILES.discard.x) / 2, y: PILES.draw.y },
  rx: 150,
  ry: 112,
  sweep: 34,
  head: 9,
  stroke: 2.5,
} as const;

/** The `+N` penalty badge, on the discard's top right corner (AC-8). */
export const PENALTY_BADGE = { x: PILES.discard.x + 34, y: PILES.discard.y - 50 } as const;

/** Callouts float up from here (AC-8). BLITZ! calls rise from the caller's seat instead. */
export const CALLOUT = { y: 262, rise: 28, width: 260 } as const;

/** Stacking while a lost match ends (AC-13): the dim, then the winner's chip above it. */
export const END_Z = { dim: 1, winner: 2 } as const;

/** The pause button, top left inside the top bar (Layout zones). */
export const PAUSE = { x: 16, y: 8 } as const;

const HAND = { y: 724, side: 12, gap: 6, maxAngle: 12, arc: 10 } as const;

/** Each opponent's fan center, by seat (index 0, your seat, is unused). */
export function opponentAnchors(seats: number): Point[] {
  const you = { x: TABLE.width / 2, y: HAND.y };
  if (seats === 2) return [you, { x: 195, y: 118 }];
  if (seats === 3) return [you, { x: 104, y: 128 }, { x: 286, y: 128 }];
  return [you, { x: 72, y: 136 }, { x: 195, y: 112 }, { x: 318, y: 136 }];
}

/** A rival's chip: its width and its gap under the fan (spec 0004). */
export const SEAT_CHIP = { width: 116, gap: 10, halfHeight: 18 } as const;

/** Your chip's and your meter's centers in the action row (spec 0008 power effects aim here). */
export const YOUR_CHIP = { x: ACTION_ROW.side + 58, y: ACTION_ROW.top + 34 } as const;
export const YOUR_METER = { x: 228, y: ACTION_ROW.top + 20 } as const;
/**
 * Your Shot Clock bar (spec 0010 AC-10): along the top of the hand zone, under the BLITZ! row
 * (and its countdown ring) and above your ice, so it clears BLITZ!, Keep and the hand.
 */
export const CLOCK_BAR = { x: 12, y: 603, width: TABLE.width - 24 } as const;
/** Your hand's top edge, where your ice forms (spec 0008, AC-15). */
export const HAND_EDGE = { y: 612, side: 12, height: 12 } as const;
/**
 * Your heat glow while you hold the bomb (spec 0011 AC-12): from `HAND_EDGE.y` down to the bottom
 * of the hand zone (the table's bottom, inside the safe area), behind your cards. It starts below
 * `CLOCK_BAR`, so the two never meet.
 */
export const BOMB_HEAT = {
  x: 0,
  y: HAND_EDGE.y,
  width: TABLE.width,
  height: TABLE.height - HAND_EDGE.y,
} as const;

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * A rival chip's box for a chip `width` wide and `height` tall: centered under the seat's fan,
 * `SEAT_CHIP.gap` below it (as `Opponents` lays it out).
 */
export function rivalChipBox(seats: number, seat: number, width: number, height: number): Box {
  const at = seatAnchor(seats, seat);
  const top = at.y + SM.height / 2 + SEAT_CHIP.gap;
  return { left: at.x - width / 2, top, right: at.x + width / 2, bottom: top + height };
}

/** Your chip's box for a chip `width` wide and `height` tall, in the action row. */
export function yourChipBox(width: number, height: number): Box {
  const top = ACTION_ROW.top + 16;
  return { left: ACTION_ROW.side, top, right: ACTION_ROW.side + width, bottom: top + height };
}

/**
 * The bomb token over a chip (spec 0011 AC-10): its right edge a quarter token past the chip's
 * right edge, its bottom `bombFx.tokenLift` above the chip's top, so it clears the clock ring,
 * the stack alert ring and the frozen and shielded marks. Offsets from the chip's own box, as
 * `PlayerChip` draws it.
 */
export const BOMB_TOKEN = {
  size: bombFx.tokenSize,
  right: -bombFx.tokenSize / 4,
  top: -(bombFx.tokenLift + bombFx.tokenSize),
} as const;

export function bombTokenBox(chip: Box): Box {
  const right = chip.right - BOMB_TOKEN.right;
  const top = chip.top + BOMB_TOKEN.top;
  return { left: right - BOMB_TOKEN.size, top, right, bottom: top + BOMB_TOKEN.size };
}

/** Where a power effect lands on a seat: a rival's chip center, or your chip. */
export function chipCenter(seats: number, seat: number): Point {
  if (seat === 0) return YOUR_CHIP;
  const at = seatAnchor(seats, seat);
  return { x: at.x, y: at.y + SM.height / 2 + SEAT_CHIP.gap + SEAT_CHIP.halfHeight };
}

/** Where a seat's cards fly from and to: its fan, or your hand's center for seat 0. */
export function seatAnchor(seats: number, seat: number): Point {
  return opponentAnchors(seats)[seat] ?? { x: TABLE.width / 2, y: TABLE.height / 2 };
}

/** Horizontal room for card centers in one row. */
const HAND_USABLE = TABLE.width - HAND.side * 2 - MD.width;

/** The hand zone (Layout zones: y 620 to the bottom), as card centers. */
const HAND_BACK_MIN = 620 + MD.height / 2;
const HAND_FRONT_MAX = TABLE.height - MD.height / 2 - HAND.arc;

/** How far the drawn card waiting on Keep sits above its slot (AC-6). */
export const DRAWN_RAISE = 18;

/**
 * Rows the hand needs (AC-3): one up to `hand.rowMax` cards, then two staggered rows, and a
 * third only when two would leave a strip under `hand.minStrip`.
 */
export function handRows(count: number): number {
  if (count <= handTokens.rowMax) return 1;
  let rows = 2;
  while (rows < count && rowStep(Math.ceil(count / rows), rows) < handTokens.minStrip) rows += 1;
  return rows;
}

/** Card spacing in a row. Several rows leave half a step for the stagger. */
function rowStep(longest: number, rows: number): number {
  if (longest <= 1) return 0;
  const steps = rows === 1 ? longest - 1 : longest;
  return Math.min(MD.width + HAND.gap, HAND_USABLE / steps);
}

/** Cards per row, back row first. Back rows take the extra cards. */
function rowCounts(count: number, rows: number): number[] {
  const base = Math.floor(count / rows);
  const extra = count % rows;
  return Array.from({ length: rows }, (_, j) => base + (j < extra ? 1 : 0));
}

/**
 * Hand slots in display order (AC-3). One fanned row, or several staggered rows `hand.rowGap`
 * apart: the first cards go to the back row, so later (front) cards draw on top.
 */
export function handSlots(count: number): Slot[] {
  if (count <= 0) return [];
  const rows = handRows(count);
  const counts = rowCounts(count, rows);
  const step = rowStep(counts[0] ?? count, rows);
  // Rows tighten past `hand.rowGap` only when a huge hand would otherwise leave the zone.
  const gap =
    rows > 1 ? Math.min(handTokens.rowGap, (HAND_FRONT_MAX - HAND_BACK_MIN) / (rows - 1)) : 0;
  const frontY = handFrontY(count);
  const slots: Slot[] = [];
  let prevFrac = -1;
  counts.forEach((n, j) => {
    const mid = (n - 1) / 2;
    // Bricks: a row whose cards would line up with the row behind shifts half a step,
    // alternating sides so the hand stays centered.
    const frac = (mid % 1) * 2;
    const shift = rows > 1 && frac === prevFrac ? (step / 2) * (j % 2 === 0 ? -1 : 1) : 0;
    prevFrac = shift === 0 ? frac : 1 - frac;
    const y = frontY - (rows - 1 - j) * gap;
    const spread = Math.min(1, n / 6);
    const angle = Math.min(HAND.maxAngle, n * 1.5) / rows;
    for (let i = 0; i < n; i++) {
      const t = mid === 0 ? 0 : (i - mid) / mid;
      slots.push({
        x: TABLE.width / 2 + (i - mid) * step + shift,
        y: y + (t * t * HAND.arc * spread) / rows,
        rotate: t * angle,
      });
    }
  });
  return slots;
}

/** The center line of the lowest (front) hand row, in design units. */
export function handFrontY(count: number): number {
  if (count <= 0) return HAND.y;
  const rows = handRows(count);
  const gap =
    rows > 1 ? Math.min(handTokens.rowGap, (HAND_FRONT_MAX - HAND_BACK_MIN) / (rows - 1)) : 0;
  return Math.min(HAND.y + ((rows - 1) * gap) / 2, HAND_FRONT_MAX);
}

/**
 * A slide that moves below this line cancels its chain (spec 0007, AC-7): `hand.cancelDrop`
 * below the lowest row's center, so moving from the back row onto the front row never cancels.
 */
export function chainCancelY(count: number): number {
  return handFrontY(count) + handTokens.cancelDrop;
}

/** Half a hand card, captured by the `cardAt` worklet as plain numbers. */
const HALF_W = MD.width / 2;
const HALF_H = MD.height / 2;

/**
 * The hand card under a point (design units), or null. Where cards overlap the one drawn on
 * top wins: the later card in display order, which is also the front row (spec 0007, AC-6).
 * Runs on the UI thread during a slide.
 */
export function cardAt(
  x: number,
  y: number,
  order: readonly CardId[],
  slots: readonly Point[],
): CardId | null {
  'worklet';
  for (let i = Math.min(order.length, slots.length) - 1; i >= 0; i--) {
    const slot = slots[i];
    const id = order[i];
    if (slot === undefined || id === undefined) continue;
    if (Math.abs(x - slot.x) <= HALF_W && Math.abs(y - slot.y) <= HALF_H) return id;
  }
  return null;
}

/** The strip each card keeps visible, so tests can hold it to `hand.minStrip`. */
export function handStrip(count: number): number {
  if (count <= 1) return MD.width;
  const rows = handRows(count);
  return Math.min(MD.width, rowStep(Math.ceil(count / rows), rows));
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
