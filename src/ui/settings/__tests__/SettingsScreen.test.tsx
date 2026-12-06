// Spec 0014 AC-2, AC-4, AC-5: the sheet's title, close, groups and rows; each toggle writes
// `settingsStore` and only then plays the tap cue (so the cue reads the new prefs); How to play
// and close hand off to the route.
import { render, screen, userEvent } from '@testing-library/react-native';

import { defaultAudioPrefs, settingsStore } from '@/stores/settingsStore';
import * as pressCue from '@/ui/pressCue';

import { SettingsScreen } from '../SettingsScreen';

beforeEach(() => {
  settingsStore.setState(defaultAudioPrefs);
  jest.restoreAllMocks();
});

function renderSheet() {
  const onClose = jest.fn();
  const onHowToPlay = jest.fn();
  return render(<SettingsScreen onClose={onClose} onHowToPlay={onHowToPlay} />).then(() => ({
    onClose,
    onHowToPlay,
  }));
}

describe('SettingsScreen', () => {
  it('shows the title, the groups and every row with its testID and role', async () => {
    await renderSheet();
    expect(screen.getByRole('header', { name: 'Settings' })).toBeOnTheScreen();
    for (const group of ['Sound', 'Help']) {
      expect(screen.getByRole('header', { name: group })).toBeOnTheScreen();
    }
    expect(screen.getByRole('button', { name: 'Close' }).props.testID).toBe('settings-close');
    expect(screen.getByRole('switch', { name: 'Sound effects' }).props.testID).toBe(
      'setting-sound',
    );
    expect(screen.getByRole('switch', { name: 'Music' }).props.testID).toBe('setting-music');
    expect(screen.getByRole('switch', { name: 'Haptics' }).props.testID).toBe('setting-haptics');
    expect(screen.getByRole('button', { name: 'How to play' }).props.testID).toBe(
      'setting-how-to-play',
    );
  });

  it.each([
    ['setting-sound', 'soundOn'],
    ['setting-music', 'musicOn'],
    ['setting-haptics', 'hapticsOn'],
  ] as const)('%s writes %s, then plays the tap cue with the new value', async (id, key) => {
    const seen: boolean[] = [];
    const cue = jest
      .spyOn(pressCue, 'playPressCue')
      .mockImplementation(() => void seen.push(settingsStore.getState()[key]));
    await renderSheet();
    const user = userEvent.setup();

    await user.press(screen.getByTestId(id));
    expect(settingsStore.getState()[key]).toBe(false);
    expect(screen.getByTestId(id)).not.toBeChecked();

    await user.press(screen.getByTestId(id));
    expect(settingsStore.getState()[key]).toBe(true);
    expect(screen.getByTestId(id)).toBeChecked();

    expect(cue).toHaveBeenCalledWith('tap');
    expect(seen).toEqual([false, true]);
  });

  it('shows a pref changed elsewhere', async () => {
    await renderSheet();
    expect(screen.getByTestId('setting-music')).toBeChecked();
    settingsStore.getState().setMusicOn(false);
    expect(await screen.findByTestId('setting-music')).not.toBeChecked();
  });

  it('plays the tap cue and hands How to play to the route', async () => {
    const cue = jest.spyOn(pressCue, 'playPressCue').mockImplementation(() => undefined);
    const { onHowToPlay } = await renderSheet();
    await userEvent.setup().press(screen.getByTestId('setting-how-to-play'));
    expect(cue).toHaveBeenCalledWith('tap');
    expect(onHowToPlay).toHaveBeenCalledTimes(1);
  });

  it('closes through onClose', async () => {
    const { onClose } = await renderSheet();
    await userEvent.setup().press(screen.getByTestId('settings-close'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
