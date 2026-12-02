// AC-8: every text and surface pair in the Accessibility contract is at least 4.5:1.
import { contrastRatio } from '../contrast';
import { color, themes } from '../tokens';

const MIN = 4.5;
const themeList = Object.entries(themes);

const pairs: [string, string, string][] = [
  ...(['ink', 'inkDim'] as const).flatMap((text) => [
    [`${text} on surface`, color.ui[text], color.ui.surface] as [string, string, string],
    [`${text} on cardBody`, color.ui[text], color.ui.cardBody] as [string, string, string],
    ...themeList.map(
      ([name, t]) =>
        [`${text} on ${name} table`, color.ui[text], t.table.bg] as [string, string, string],
    ),
  ]),
  // Button labels on surface (primary cyan, secondary and icon ink, blitz magenta).
  ['primary label on surface', color.card.b.base, color.ui.surface],
  ['secondary label on surface', color.ui.ink, color.ui.surface],
  ['blitz label on surface', color.card.a.base, color.ui.surface],
  // Badge labels (cardBody) on each tone; brand is each theme's frame.
  ['badge on success', color.ui.cardBody, color.ui.success],
  ['badge on warn', color.ui.cardBody, color.ui.warn],
  ['badge on danger', color.ui.cardBody, color.ui.danger],
  ...themeList.map(
    ([name, t]) =>
      [`badge on ${name} brand`, color.ui.cardBody, t.cardBack.frame] as [string, string, string],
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
