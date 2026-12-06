// Spec 0012 AC-19: the gallery's Audio section. Three switches over the prefs store, the
// active backend's name, and one button per cue that fires its sound and haptic.
import { render, screen, userEvent } from '@testing-library/react-native';

import * as audio from '@/services/audio';
import * as haptics from '@/services/haptics';
import { settingsStore } from '@/stores/settingsStore';

import { AudioPanel } from '../AudioPanel';

beforeEach(() => {
  jest.restoreAllMocks();
  settingsStore.setState({ soundOn: true, musicOn: true, hapticsOn: true });
});

describe('the Audio panel', () => {
  it.each([
    ['audio-sound-toggle', 'Sound', 'soundOn'],
    ['audio-music-toggle', 'Music', 'musicOn'],
    ['audio-haptics-toggle', 'Haptics', 'hapticsOn'],
  ] as const)('%s is a switch that flips %s', async (testID, name, key) => {
    const user = userEvent.setup();
    await render(<AudioPanel />);
    const toggle = screen.getByTestId(testID);
    expect(screen.getByRole('switch', { name })).toBe(toggle);
    expect(toggle).toBeChecked();

    await user.press(toggle);

    expect(settingsStore.getState()[key]).toBe(false);
    expect(screen.getByTestId(testID)).not.toBeChecked();
  });

  it('shows the active backend', async () => {
    jest.spyOn(audio, 'backendName').mockReturnValue('expoaudio');
    await render(<AudioPanel />);
    expect(screen.getByTestId('audio-backend')).toHaveTextContent('expoaudio');
  });

  it('has one button per cue that fires its sound and haptic', async () => {
    const play = jest.spyOn(audio, 'playCue').mockImplementation(() => undefined);
    const buzz = jest.spyOn(haptics, 'haptic').mockImplementation(() => undefined);
    const user = userEvent.setup();
    await render(<AudioPanel />);
    for (const id of audio.CUE_IDS) {
      expect(screen.getByTestId(`cue-${id}`)).toHaveProp('accessibilityRole', 'button');
    }

    await user.press(screen.getByTestId('cue-bomb.blast'));

    expect(play).toHaveBeenCalledWith('bomb.blast');
    expect(buzz).toHaveBeenCalledWith('heavy');
  });

  it('fires no haptic for a cue that has none', async () => {
    jest.spyOn(audio, 'playCue').mockImplementation(() => undefined);
    const buzz = jest.spyOn(haptics, 'haptic').mockImplementation(() => undefined);
    const user = userEvent.setup();
    await render(<AudioPanel />);

    await user.press(screen.getByTestId('cue-deal'));

    expect(buzz).not.toHaveBeenCalled();
  });
});
