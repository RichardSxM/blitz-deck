// Bomb layout (spec 0011 AC-10, AC-12): the token above a chip clears the clock ring, the stack
// alert ring, the ice (with its flake) and the shield at 2, 3 and 4 seats, for narrow and wide
// chips, and stays on screen. Your heat glow sits under the hand's top edge, below the clock bar.
import { CLOCK_RING_REACH } from '@/ui/match/ShotClock';
import { bombFx, clockFx, powerFx } from '@/ui/theme';

import {
  BOMB_HEAT,
  BOMB_TOKEN,
  bombTokenBox,
  CLOCK_BAR,
  HAND_EDGE,
  rivalChipBox,
  SEAT_CHIP,
  TABLE,
  yourChipBox,
  type Box,
} from '../layout';

function grow(b: Box, x: number, y = x): Box {
  return { left: b.left - x, top: b.top - y, right: b.right + x, bottom: b.bottom + y };
}

function overlaps(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/** Every mark `PlayerChip` can draw around a chip, as boxes (see `ShotClock`, `PowerStatus`). */
function chipMarks(chip: Box): Record<string, Box> {
  const ice = grow(chip, powerFx.overlayPad);
  // The flake: 14 square, 7 past the ice box's top right corner.
  const flake = {
    left: ice.right + 7 - 14,
    top: ice.top - 7,
    right: ice.right + 7,
    bottom: ice.top + 7,
  };
  const hexPad = powerFx.overlayPad + 3;
  return {
    clockRing: grow(chip, CLOCK_RING_REACH),
    // The alert ring sits 4 past the clock ring.
    alertRing: grow(chip, CLOCK_RING_REACH + 4),
    ice,
    flake,
    shield: grow(chip, hexPad * 2, hexPad),
  };
}

/** Narrow and wide chips: a short name with no tag, up to the seat's full width with the pips. */
const RIVAL_SIZES = [
  { w: 64, h: 36 },
  { w: SEAT_CHIP.width, h: 36 },
  { w: SEAT_CHIP.width, h: 58 },
];
const YOUR_SIZES = [
  { w: 64, h: 36 },
  { w: 140, h: 36 },
];

function expectClear(chip: Box, where: string): void {
  const token = bombTokenBox(chip);
  for (const [name, mark] of Object.entries(chipMarks(chip))) {
    if (overlaps(token, mark)) throw new Error(`${where}: the token overlaps the ${name}`);
  }
  expect(token.left).toBeGreaterThanOrEqual(0);
  expect(token.top).toBeGreaterThanOrEqual(0);
  expect(token.right).toBeLessThanOrEqual(TABLE.width);
  expect(token.bottom).toBeLessThanOrEqual(TABLE.height);
}

describe('bomb token placement (spec 0011 AC-10)', () => {
  it('is the token size, a quarter past the right edge, above the chip', () => {
    expect(BOMB_TOKEN.size).toBe(bombFx.tokenSize);
    const token = bombTokenBox({ left: 100, top: 200, right: 180, bottom: 236 });
    expect(token.right).toBe(180 + bombFx.tokenSize / 4);
    expect(token.bottom).toBe(200 - bombFx.tokenLift);
  });

  it.each([2, 3, 4])('clears every chip mark and stays on screen at %i seats', (seats) => {
    for (let seat = 1; seat < seats; seat++) {
      for (const { w, h } of RIVAL_SIZES) {
        expectClear(rivalChipBox(seats, seat, w, h), `seat ${seat} of ${seats}, ${w} × ${h}`);
      }
    }
    for (const { w, h } of YOUR_SIZES) expectClear(yourChipBox(w, h), `your chip ${w} × ${h}`);
  });
});

describe('your heat glow (spec 0011 AC-12)', () => {
  it('runs from the hand top edge to the bottom of the table, below the clock bar', () => {
    expect(BOMB_HEAT.y).toBe(HAND_EDGE.y);
    expect(BOMB_HEAT.y + BOMB_HEAT.height).toBe(TABLE.height);
    expect(BOMB_HEAT.x).toBe(0);
    expect(BOMB_HEAT.width).toBe(TABLE.width);
    // The bar at its thickest still ends above the glow.
    expect(CLOCK_BAR.y + clockFx.barHeight[1]).toBeLessThanOrEqual(BOMB_HEAT.y);
  });
});
