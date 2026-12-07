// Spec 0008 AC-9, AC-10: the Home character tile and the picker sheet. A cold launch picks
// Random; the tile opens the picker in Blitz and dims in Classic with no layout shift; the
// picker is a radio group of five rows, and a tap sets the pick and closes the sheet.
import { render, screen, userEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { UNLOCK_TRACK } from '@/match/progression';
import { profileStore, resetProfileForTests } from '@/stores/profileStore';
import { resetSetupForTests, setupStore } from '@/stores/setupStore';
import { powerWords, size } from '@/ui/theme';

import { CharacterPicker } from '../CharacterPicker';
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

beforeEach(() => {
  resetSetupForTests();
  resetIntroForTests();
  // These are spec 0008's picks with every character owned; spec 0015's locks have their own
  // suite (progress.test.tsx).
  resetProfileForTests();
  profileStore.setState({ owned: UNLOCK_TRACK.flat() });
});

describe('Home character tile (AC-9)', () => {
  it('picks Random on a cold launch, opens the picker in Blitz, and Play sends the pick', async () => {
    const user = userEvent.setup();
    const onPlay = jest.fn();
    const onPick = jest.fn();
    expect(setupStore.getState().character).toBe('random');
    await render(<HomeScreen onPlay={onPlay} onPickCharacter={onPick} />);

    const tile = screen.getByTestId('character-tile');
    expect(tile.props.accessibilityRole).toBe('button');
    expect(tile.props.accessibilityLabel).toBe('Character, Random');
    expect(screen.getByTestId('character-hint')).toHaveTextContent(
      'Random: A surprise every match',
    );
    await user.press(tile);
    expect(onPick).toHaveBeenCalledTimes(1);

    setupStore.getState().setCharacter('glitch');
    await user.press(screen.getByTestId('play-button'));
    expect(onPlay).toHaveBeenCalledWith(4, 'normal', 'blitz', 'glitch');
  });

  it('dims and disables the tile in Classic, with the same size and the reason as hint', async () => {
    const user = userEvent.setup();
    const onPick = jest.fn();
    await render(<HomeScreen onPlay={jest.fn()} onPickCharacter={onPick} />);
    const blitzStyle = StyleSheet.flatten(screen.getByTestId('character-tile').props.style);

    await user.press(screen.getByTestId('mode-classic'));
    const tile = screen.getByTestId('character-tile');
    expect(tile.props.accessibilityLabel).toBe(powerWords.blitzOnly);
    expect(tile.props.accessibilityState?.disabled).toBe(true);
    expect(screen.getByTestId('character-hint')).toHaveTextContent(powerWords.blitzOnly);
    await user.press(tile);
    expect(onPick).not.toHaveBeenCalled();

    const classicStyle = StyleSheet.flatten(tile.props.style);
    expect(classicStyle.width).toBe(blitzStyle.width);
    expect(classicStyle.minHeight).toBe(blitzStyle.minHeight);
    expect(classicStyle.opacity).toBeLessThan(1);
  });
});

describe('picker (AC-10)', () => {
  it('lists Random then the roster as radios, checked on your pick', async () => {
    setupStore.getState().setCharacter('ember');
    await render(<CharacterPicker onDone={jest.fn()} />);
    const ids = ['random', 'frostbyte', 'ember', 'glitch', 'aegis'];
    const rows = ids.map((id) => screen.getByTestId(`character-${id}`));
    expect(rows.map((r) => r.props.accessibilityRole)).toEqual(Array(5).fill('radio'));
    expect(rows.map((r) => Boolean(r.props.accessibilityState?.checked))).toEqual([
      false,
      false,
      true,
      false,
      false,
    ]);
    expect(rows[0]?.props.accessibilityLabel).toBe('Random, A surprise every match');
    expect(rows[1]?.props.accessibilityLabel).toMatch(/^Frostbyte, Freeze, /);
    for (const row of rows) {
      const style = StyleSheet.flatten(
        typeof row.props.style === 'function'
          ? row.props.style({ pressed: false })
          : row.props.style,
      );
      expect(style.minHeight).toBeGreaterThanOrEqual(size.hit.min);
    }
  });

  it('sets the pick and closes on tap', async () => {
    const user = userEvent.setup();
    const onDone = jest.fn();
    await render(<CharacterPicker onDone={onDone} />);
    await user.press(screen.getByTestId('character-aegis'));
    expect(setupStore.getState().character).toBe('aegis');
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
