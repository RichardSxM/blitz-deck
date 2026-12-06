// Spec 0015 AC-14, AC-15: the six unlocked looks draw their baked art; the defaults stay in code.
import { render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { CardBack } from '@/render/cards/CardBack';
import { TableBackground } from '@/render/effects/TableBackground';
import { composeTheme, looks, ThemeProvider } from '@/ui/theme';

// Skia stands in as plain views: the test checks which layers draw, not the pixels.
jest.mock('@shopify/react-native-skia', () => {
  const { View: RNView } = jest.requireActual<typeof import('react-native')>('react-native');
  const builder = { moveTo: jest.fn(), lineTo: jest.fn(), build: jest.fn(() => ({})) };
  return {
    Canvas: ({ children }: { children?: ReactNode }) => <RNView testID="skia">{children}</RNView>,
    Group: ({ children }: { children?: ReactNode }) => <>{children}</>,
    Rect: ({ children }: { children?: ReactNode }) => <>{children}</>,
    Path: () => <RNView testID="table-grid" />,
    RadialGradient: () => null,
    Skia: { PathBuilder: { Make: () => builder } },
    vec: (x: number, y: number) => ({ x, y }),
  };
});

const BACKS = Object.keys(looks.cardBack) as (keyof typeof looks.cardBack)[];
const TABLES = Object.keys(looks.table) as (keyof typeof looks.table)[];

describe('baked look art', () => {
  it('gives every look but the defaults an image', () => {
    expect(BACKS.filter((id) => 'image' in looks.cardBack[id])).toEqual([
      'circuit',
      'afterglow',
      'arcadeToken',
    ]);
    expect(TABLES.filter((id) => 'image' in looks.table[id])).toEqual([
      'rooftop',
      'deepTide',
      'copperLounge',
    ]);
  });

  it.each(BACKS)('draws the %s back from art only when it has some', async (id) => {
    await render(
      <View>
        <ThemeProvider theme={composeTheme(id, 'neonGrid')}>
          <CardBack size="md" />
        </ThemeProvider>
      </View>,
    );
    const hasArt = 'image' in looks.cardBack[id];
    expect(screen.queryByTestId('card-back-art') !== null).toBe(hasArt);
    // The code drawn back keeps its wordmark; the art replaces it.
    expect(screen.queryByText('BLITZ!') !== null).toBe(!hasArt);
  });

  it.each(TABLES)('draws the %s table from art only when it has some', async (id) => {
    await render(
      <View>
        <TableBackground theme={composeTheme('blitz', id)} gridShimmer={false} />
      </View>,
    );
    const hasArt = 'image' in looks.table[id];
    expect(screen.queryByTestId('table-art') !== null).toBe(hasArt);
    // The art replaces the code drawn grid; the vignette canvas stays either way.
    expect(screen.queryByTestId('table-grid') !== null).toBe(!hasArt);
    expect(screen.getByTestId('skia')).toBeTruthy();
  });
});
