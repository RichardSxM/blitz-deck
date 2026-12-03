// Spec 0001 coordinate space, used by spec 0003: layouts are drawn at 390 × 844 and scaled
// uniformly so they fit the safe area in both directions.
import * as fc from 'fast-check';

import { DESIGN_HEIGHT, DESIGN_WIDTH, designScale } from '@/ui/theme';

describe('designScale', () => {
  it('is 1 at the design size', () => {
    expect(designScale(DESIGN_WIDTH, DESIGN_HEIGHT)).toBe(1);
  });

  it('is limited by the narrower side', () => {
    // Wide and short: height limits.
    expect(designScale(DESIGN_WIDTH * 2, DESIGN_HEIGHT)).toBe(1);
    // Narrow and tall: width limits.
    expect(designScale(DESIGN_WIDTH / 2, DESIGN_HEIGHT * 2)).toBe(0.5);
  });

  it.each([
    [0, 844],
    [390, 0],
    [-10, 844],
  ])('falls back to 1 for a degenerate size %p × %p', (w, h) => {
    expect(designScale(w, h)).toBe(1);
  });

  it('always fits the design space inside the window', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 4000 }), fc.integer({ min: 1, max: 4000 }), (w, h) => {
        const s = designScale(w, h);
        return s > 0 && DESIGN_WIDTH * s <= w + 1e-9 && DESIGN_HEIGHT * s <= h + 1e-9;
      }),
    );
  });
});
