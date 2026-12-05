// Spec 0006: the home screen without a router. Play reports `(seats, difficulty, mode)` from the
// lit chips (AC-2, AC-4; spec 0007, AC-4), the setup survives a remount (AC-5), the hint follows the level (AC-3),
// the hero fan shows the three spec cards and hides them from readers (AC-1, AC-9), and the
// entrance plays once per process (AC-7). Motion itself is checked on device.
import { render, screen, userEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { cardOf } from '@/engine';
import { initialSetupState, setupStore } from '@/stores/setupStore';
import { DIFFICULTIES, difficultyHint } from '@/ui/difficulty';
import { motion } from '@/ui/theme';

import { hasIntroPlayed, HERO_CARDS, introPlan } from '../HomeHero';
import { HomeScreen, resetIntroForTests } from '../HomeScreen';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appVariant: 'development' } } },
}));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/render/effects/TableBackground', () => ({ TableBackground: () => null }));
jest.mock('@/render/effects/SlamFx', () => ({ SlamFx: () => null }));
jest.mock('@/render/effects/BombBlast', () => ({ BombBlast: () => null }));
jest.mock('@/services/sentry', () => ({
  sentryEnabled: false,
  sendTestError: jest.fn(),
  throwTestCrash: jest.fn(),
}));

const checked = (testID: string) =>
  Boolean(screen.getByTestId(testID).props.accessibilityState?.checked);

interface HeroCardStyle {
  opacity?: number;
  transform?: { translateY?: number; rotate?: string }[];
}

/** The flattened style a hero card renders with, animated values included. */
const heroCardStyle = (slot: number): HeroCardStyle =>
  StyleSheet.flatten(
    screen.getByTestId(`hero-card-${slot}`, { includeHiddenElements: true }).props.style,
  ) as HeroCardStyle;

beforeEach(() => {
  setupStore.setState(initialSetupState);
  resetIntroForTests();
});

describe('HomeScreen setup and Play', () => {
  it('lights Blitz, Rivals 3 and Normal on a cold launch, and Play sends them', async () => {
    const onPlay = jest.fn();
    await render(<HomeScreen onPlay={onPlay} />);

    expect(checked('mode-blitz')).toBe(true);
    expect(checked('mode-classic')).toBe(false);
    expect(checked('rivals-3')).toBe(true);
    expect(checked('difficulty-normal')).toBe(true);
    await userEvent.setup().press(screen.getByTestId('play-button'));

    expect(onPlay).toHaveBeenCalledWith(4, 'normal', 'blitz', 'random');
  });

  it('sends the chips you lit: Classic, Rivals 1 and Hard deal 2 seats at Hard', async () => {
    const onPlay = jest.fn();
    const user = userEvent.setup();
    await render(<HomeScreen onPlay={onPlay} />);

    await user.press(screen.getByTestId('mode-classic'));
    await user.press(screen.getByTestId('rivals-1'));
    await user.press(screen.getByTestId('difficulty-hard'));
    await user.press(screen.getByTestId('play-button'));

    expect(onPlay).toHaveBeenCalledWith(2, 'hard', 'classic', 'random');
    expect(['mode-classic', 'mode-blitz'].filter(checked)).toEqual(['mode-classic']);
    expect(['rivals-1', 'rivals-2', 'rivals-3'].filter(checked)).toEqual(['rivals-1']);
    expect(DIFFICULTIES.filter((d) => checked(`difficulty-${d}`))).toEqual(['hard']);
  });

  it('keeps the setup across a remount, and a reset brings the defaults back', async () => {
    const user = userEvent.setup();
    const first = await render(<HomeScreen onPlay={jest.fn()} />);
    await user.press(screen.getByTestId('mode-classic'));
    await user.press(screen.getByTestId('rivals-2'));
    await user.press(screen.getByTestId('difficulty-easy'));
    await first.unmount();

    await render(<HomeScreen onPlay={jest.fn()} />);
    expect(checked('mode-classic')).toBe(true);
    expect(checked('rivals-2')).toBe(true);
    expect(checked('difficulty-easy')).toBe(true);

    setupStore.setState(initialSetupState);
    await render(<HomeScreen onPlay={jest.fn()} />);
    expect(checked('mode-blitz')).toBe(true);
    expect(checked('rivals-3')).toBe(true);
    expect(checked('difficulty-normal')).toBe(true);
  });

  it.each(DIFFICULTIES)('shows the %s hint as a polite live region', async (level) => {
    await render(<HomeScreen onPlay={jest.fn()} />);

    await userEvent.setup().press(screen.getByTestId(`difficulty-${level}`));

    const hint = screen.getByTestId('difficulty-hint');
    expect(hint).toHaveTextContent(difficultyHint(level));
    expect(hint.props.accessibilityLiveRegion).toBe('polite');
    expect(hint.props.numberOfLines).toBe(2);
  });
});

describe('HomeScreen accessibility', () => {
  it('names the rows as radio groups, the rival chips by count, and Play as a button', async () => {
    await render(<HomeScreen onPlay={jest.fn()} />);

    expect(screen.getByTestId('mode-group').props).toMatchObject({
      accessibilityRole: 'radiogroup',
      accessibilityLabel: 'Mode',
    });
    expect(screen.getByTestId('rivals-group').props).toMatchObject({
      accessibilityRole: 'radiogroup',
      accessibilityLabel: 'Rivals',
    });
    expect(screen.getByTestId('difficulty-group').props).toMatchObject({
      accessibilityRole: 'radiogroup',
      accessibilityLabel: 'Difficulty',
    });
    const radios = [
      'Classic',
      'Blitz',
      '1 rival',
      '2 rivals',
      '3 rivals',
      'Easy',
      'Normal',
      'Hard',
    ];
    for (const name of radios) {
      expect(screen.getByRole('radio', { name })).toBeTruthy();
    }
    expect(screen.getByRole('header', { name: 'BLITZ DECK' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Play' })).toBe(screen.getByTestId('play-button'));
  });

  it('hides the hero fan from screen readers on its wrapper', async () => {
    await render(<HomeScreen onPlay={jest.fn()} />);

    const fan = screen.getByTestId('hero-fan', { includeHiddenElements: true });
    expect(fan.props.accessibilityElementsHidden).toBe(true);
    expect(fan.props.importantForAccessibility).toBe('no-hide-descendants');
    // Hidden cards drop out of the accessibility tree, so role queries no longer find them.
    expect(screen.queryAllByRole('image')).toHaveLength(0);
    expect(screen.getByTestId('hero-card-0', { includeHiddenElements: true })).toBeTruthy();
  });
});

describe('Hero cards', () => {
  it('are Magenta 7, a Prism shown as Cyan, and Lime +2', () => {
    const [left, center, right] = HERO_CARDS.map((c) => ({
      ...cardOf(c.id),
      chosen: c.chosenColor,
    }));
    expect(left).toMatchObject({ color: 'a', face: 7 });
    expect(center).toMatchObject({ color: null, face: 'wild', chosen: 'b' });
    expect(right).toMatchObject({ color: 'c', face: 'draw2' });
    expect(HERO_CARDS.map((c) => c.angle)).toEqual([-8, 0, 8]);
  });
});

describe('Entrance', () => {
  it('fans the cards in, then lights the wordmark, within 600 ms', () => {
    const plan = introPlan(false);
    const end = plan.wordmarkDelay + motion.duration[plan.wordmark];

    expect(plan.kind).toBe('fan');
    expect(plan.cardDelays).toEqual([0, 80, 160]);
    expect(plan.wordmarkDelay).toBe(160 + motion.duration.base);
    expect(end).toBe(560);
  });

  it('is a single quick fade under Reduce Motion', () => {
    const plan = introPlan(true);

    expect(plan.kind).toBe('fade');
    expect(motion.reduced.duration[plan.wordmark]).toBe(160);
  });

  it('plays on the first home render only', async () => {
    expect(hasIntroPlayed()).toBe(false);
    const first = await render(<HomeScreen onPlay={jest.fn()} />);
    expect(hasIntroPlayed()).toBe(true);
    // The first visit starts hidden and lowered, ready to rise.
    expect(heroCardStyle(0)).toMatchObject({ opacity: 0, transform: [{}, { rotate: '0deg' }] });
    expect(heroCardStyle(0).transform?.[0]?.translateY).toBeGreaterThan(0);
    await first.unmount();

    await render(<HomeScreen onPlay={jest.fn()} />);
    expect(hasIntroPlayed()).toBe(true);
    // A later visit starts on the settled frame: full opacity, no rise, the card's own angle.
    HERO_CARDS.forEach((hero, slot) => {
      expect(heroCardStyle(slot)).toMatchObject({
        opacity: 1,
        transform: [{ translateY: 0 }, { rotate: `${hero.angle}deg` }],
      });
    });
  });
});

describe('Dev tools', () => {
  it('keeps the four dev buttons and drops the old difficulty buttons', async () => {
    await render(<HomeScreen onPlay={jest.fn()} />);

    for (const id of [
      'open-design-gallery',
      'open-render-spike',
      'sentry-test-error',
      'sentry-test-crash',
    ]) {
      expect(screen.getByTestId(id)).toBeTruthy();
    }
    for (const id of ['play-easy', 'play-normal', 'play-hard']) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
    expect(screen.getByTestId('home-scroll')).toBeTruthy();
  });
});
