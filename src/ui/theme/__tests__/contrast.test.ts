// AC-8: every text and surface pair in the Accessibility contract is at least 4.5:1.
import { contrastRatio } from '../contrast';
import { color, galleryAlt, looks } from '../tokens';

const MIN = 4.5;
// Every table (spec 0015 AC-15) and every card back's frame (the brand badge fill), plus the
// gallery's throwaway look.
const tableList = [...Object.entries(looks.table), ['galleryAlt', galleryAlt.table] as const];
const backList = [...Object.entries(looks.cardBack), ['galleryAlt', galleryAlt.cardBack] as const];

const pairs: [string, string, string][] = [
  ...(['ink', 'inkDim'] as const).flatMap((text) => [
    [`${text} on surface`, color.ui[text], color.ui.surface] as [string, string, string],
    [`${text} on cardBody`, color.ui[text], color.ui.cardBody] as [string, string, string],
    ...tableList.flatMap(([name, t]) => [
      [`${text} on ${name} table`, color.ui[text], t.bg] as [string, string, string],
      [`${text} on ${name} table center`, color.ui[text], t.bgCenter] as [string, string, string],
    ]),
  ]),
  // Button labels on surface (primary cyan, secondary and icon ink, blitz magenta).
  ['primary label on surface', color.card.b.base, color.ui.surface],
  ['secondary label on surface', color.ui.ink, color.ui.surface],
  ['blitz label on surface', color.card.a.base, color.ui.surface],
  // Badge labels (cardBody) on each tone; brand is each theme's frame.
  ['badge on success', color.ui.cardBody, color.ui.success],
  ['badge on warn', color.ui.cardBody, color.ui.warn],
  ['badge on danger', color.ui.cardBody, color.ui.danger],
  ...backList.map(
    ([name, b]) =>
      [`badge on ${name} brand`, color.ui.cardBody, b.frame] as [string, string, string],
  ),
];

describe('token contrast', () => {
  it.each(pairs)('%s is at least 4.5:1', (_label, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(MIN);
  });

  it('measures known pairs correctly', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#777777')).toBeCloseTo(1, 5);
  });
});
