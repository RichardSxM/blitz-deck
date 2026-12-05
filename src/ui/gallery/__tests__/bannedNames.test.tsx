// AC-15: the full gallery tree never shows or speaks Skip, Reverse, Wild or Draw Two.
// The Skia parts draw no words, so they are stubbed out to keep Skia out of Jest.
import { render, screen } from '@testing-library/react-native';

import { DesignGallery } from '../DesignGallery';

jest.mock('expo-router', () => ({
  router: { canGoBack: () => false, back: jest.fn(), replace: jest.fn() },
}));
jest.mock('@/render/effects/TableBackground', () => ({ TableBackground: () => null }));
jest.mock('@/render/effects/SlamFx', () => ({ SlamFx: () => null }));
jest.mock('@/render/effects/BombBlast', () => ({ BombBlast: () => null }));
jest.mock('../SkiaTypeSample', () => ({ SkiaTypeSample: () => null }));
jest.mock('../StressScene', () => ({ StressScene: () => null }));

const BANNED = /\b(Skip|Reverse|Wild|Draw Two)\b/;

type Node = ReturnType<typeof screen.getByTestId>;

function textOf(node: Node): string[] {
  return node.children.flatMap((child: Node | string) =>
    typeof child === 'string' ? [child] : textOf(child),
  );
}

describe('Design Gallery names', () => {
  it('has no banned name in any text node or accessibility label', async () => {
    await render(<DesignGallery />);
    const root = screen.getByTestId('design-gallery');

    const words = textOf(root);
    const labels = root
      .queryAll((node) => typeof node.props.accessibilityLabel === 'string')
      .map((node) => node.props.accessibilityLabel as string);

    // Guard against a vacuous pass: the deck and controls really rendered.
    expect(words).toContain('Design Gallery');
    expect(labels).toContain('Magenta 1');
    // The Every face panel alone holds 52 cards (4 colors × 12 faces, plus 4).
    expect(labels.length).toBeGreaterThan(52);

    expect(words.filter((w) => BANNED.test(w))).toEqual([]);
    expect(labels.filter((l) => BANNED.test(l))).toEqual([]);
  });
});
