// Hand layout (spec 0004, AC-3): one fanned row up to `hand.rowMax`, then staggered rows that
// keep every strip at least `hand.minStrip` wide and stay inside the table.
import { hand, size } from '@/ui/theme';

import { handRows, handSlots, handStrip, TABLE } from '../layout';

const MD = size.card.md;

describe('hand layout', () => {
  it(`keeps one row up to ${hand.rowMax} cards and splits into two at ${hand.rowMax + 1}`, () => {
    expect(handRows(hand.rowMax)).toBe(1);
    expect(handRows(hand.rowMax + 1)).toBe(2);
    const ys = new Set(handSlots(hand.rowMax + 1).map((s) => Math.round(s.y / hand.rowGap)));
    expect(ys.size).toBe(2);
  });

  it('adds a third row only when two rows would break the minimum strip', () => {
    let first3 = 0;
    for (let n = hand.rowMax + 1; n <= 60 && first3 === 0; n++) {
      if (handRows(n) === 3) first3 = n;
    }
    expect(first3).toBeGreaterThan(hand.rowMax + 1);
    // Two rows of ceil(n / 2) at the row before the split still clear the strip.
    expect(handStrip(first3 - 1)).toBeGreaterThanOrEqual(hand.minStrip);
  });

  it(`keeps every strip at least ${hand.minStrip} and every card inside the table`, () => {
    for (let n = 1; n <= 60; n++) {
      const slots = handSlots(n);
      expect(slots).toHaveLength(n);
      expect(handStrip(n)).toBeGreaterThanOrEqual(hand.minStrip);
      for (const s of slots) {
        expect(s.x - MD.width / 2).toBeGreaterThanOrEqual(0);
        expect(s.x + MD.width / 2).toBeLessThanOrEqual(TABLE.width);
        expect(s.y + MD.height / 2).toBeLessThanOrEqual(TABLE.height);
      }
    }
  });

  it('puts later cards in front: rows step down the screen in display order', () => {
    const slots = handSlots(hand.rowMax + 5);
    for (let i = 1; i < slots.length; i++) {
      expect(Math.round((slots[i]?.y ?? 0) / hand.rowGap)).toBeGreaterThanOrEqual(
        Math.round((slots[i - 1]?.y ?? 0) / hand.rowGap),
      );
    }
  });

  it('staggers adjacent rows by half a step', () => {
    for (const n of [hand.rowMax + 1, hand.rowMax + 2, 20, 21]) {
      const slots = handSlots(n);
      const rowOf = (y: number) => Math.round(y / hand.rowGap);
      const back = slots.filter((s) => rowOf(s.y) === rowOf(slots[0]?.y ?? 0)).map((s) => s.x);
      const front = slots.filter((s) => rowOf(s.y) !== rowOf(slots[0]?.y ?? 0)).map((s) => s.x);
      const step = (back[1] ?? 0) - (back[0] ?? 0);
      for (const x of front) {
        const offset = Math.abs((((x - (back[0] ?? 0)) % step) + step) % step);
        expect(Math.abs(offset - step / 2)).toBeLessThan(0.01);
      }
    }
  });
});
