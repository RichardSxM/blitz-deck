// AC-7, AC-8, AC-12: Panel titles are headings, icons are hidden from screen readers (the
// control carries the name), and the brand Badge follows the active theme.
import { render, screen } from '@testing-library/react-native';
import { StyleSheet, Text, View } from 'react-native';

import { color, composeTheme, looks, ThemeProvider, type CardBackLookId } from '@/ui/theme';

import { Badge } from '../Badge';
import { Icon, ICON_NAMES } from '../Icon';
import { Panel } from '../Panel';

describe('Panel', () => {
  it('reads its title as a heading', async () => {
    await render(
      <Panel title="Controls">
        <Text>body</Text>
      </Panel>,
    );
    expect(screen.getByRole('header', { name: 'Controls' })).toBeOnTheScreen();
  });

  it('has no heading without a title', async () => {
    await render(
      <Panel>
        <Text>body</Text>
      </Panel>,
    );
    expect(screen.queryByRole('header')).toBeNull();
    expect(screen.getByText('body')).toBeOnTheScreen();
  });
});

describe('Icon', () => {
  it('allows exactly the seventeen approved icons (spec 0008 adds the five emblems, spec 0015 the lock, spec 0018 the check)', () => {
    expect(ICON_NAMES).toHaveLength(17);
  });

  it.each(ICON_NAMES)('%s renders hidden from screen readers', async (name) => {
    await render(
      <View testID="host">
        <Icon name={name} />
      </View>,
    );
    const [wrapper] = screen
      .getByTestId('host')
      .queryAll((node) => node.props.accessibilityElementsHidden === true);

    expect(wrapper?.props.importantForAccessibility).toBe('no-hide-descendants');
  });
});

describe('Badge', () => {
  function fillOf(testID: string) {
    return StyleSheet.flatten(screen.getByTestId(testID).props.style).backgroundColor;
  }

  it.each(['success', 'warn', 'danger'] as const)(
    'fills a %s badge with its token',
    async (tone) => {
      await render(<Badge label="x" tone={tone} testID="badge" />);
      expect(fillOf('badge')).toBe(color.ui[tone]);
    },
  );

  it.each(Object.keys(looks.cardBack) as CardBackLookId[])(
    'fills the brand badge from the %s card back',
    async (back) => {
      await render(
        <ThemeProvider theme={composeTheme(back, 'neonGrid')}>
          <Badge label="x" tone="brand" testID="badge" />
        </ThemeProvider>,
      );
      expect(fillOf('badge')).toBe(looks.cardBack[back].frame);
    },
  );

  it('keeps its label on one line', async () => {
    await render(<Badge label="tier high" tone="success" />);
    expect(screen.getByText('tier high').props.numberOfLines).toBe(1);
  });
});
