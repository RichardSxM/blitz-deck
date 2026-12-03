// AC-5: if baking fails, cards fall back to an RN shadow glow and Sentry gets one report.
import { render, screen } from '@testing-library/react-native';
import { Image, StyleSheet } from 'react-native';

import { Card } from '@/render/cards/Card';

import { bakeGlowSprites } from '../glowSprites';
import { glowSpriteStore } from '../glowStore';

// Skia's official mock, then a failing surface.
jest.mock('@shopify/react-native-skia', () => ({
  BlurStyle: { Normal: 0 },
  Skia: {
    Surface: { Make: jest.fn(() => null) },
    Paint: jest.fn(),
    Color: jest.fn(),
    MaskFilter: { MakeBlur: jest.fn() },
  },
}));

const Sentry = jest.requireMock('@sentry/react-native') as { captureException: jest.Mock };

beforeEach(() => {
  glowSpriteStore.reset();
  jest.clearAllMocks();
});

describe('glow bake failure', () => {
  it('stores null and reports to Sentry exactly once', () => {
    expect(bakeGlowSprites()).toBe(false);
    expect(bakeGlowSprites()).toBe(false); // already settled: no second report
    expect(glowSpriteStore.get()).toBeNull();
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
  });

  it('renders cards with the shadow glow instead of a sprite', async () => {
    bakeGlowSprites();
    await render(<Card cardId={3} faceUp size="md" state="rest" testID="card-3" />);
    const card = screen.getByTestId('card-3');
    expect(card.queryAll((n) => n.type === 'Image')).toHaveLength(0);
    const shadow = card.queryAll(
      (n) => StyleSheet.flatten(n.props.style)?.shadowColor !== undefined,
    );
    expect(shadow.length).toBeGreaterThan(0);
  });

  it('renders the sprite image when the bake succeeded', async () => {
    glowSpriteStore.set({ sm: 'data:sm', md: 'data:md', lg: 'data:lg' });
    await render(<Card cardId={3} faceUp size="md" state="rest" testID="card-3" />);
    const images = screen.getByTestId('card-3').queryAll((n) => n.props.source?.uri === 'data:md');
    expect(images.length).toBeGreaterThan(0);
    expect(Image).toBeDefined();
  });
});
