// Spec 0014 AC-2, AC-4 to AC-7: the sheet's title, close, groups and rows; each toggle writes
// `settingsStore` and only then plays the tap cue (so the cue reads the new prefs); How to play
// and close hand off to the route; the legal rows show only for an `https` URL and share one
// guard; the version line reads the app info.
import { act, render, screen, userEvent } from '@testing-library/react-native';

import { getAppInfo } from '@/services/appInfo';
import { LEGAL_URLS, openLegalPage } from '@/services/legal';
import { defaultAudioPrefs, settingsStore } from '@/stores/settingsStore';
import * as pressCue from '@/ui/pressCue';

import { SettingsScreen } from '../SettingsScreen';

jest.mock('@/services/appInfo', () => ({ getAppInfo: jest.fn() }));
jest.mock('@/services/legal', () => ({
  ...jest.requireActual<typeof import('@/services/legal')>('@/services/legal'),
  openLegalPage: jest.fn(),
}));

const appInfo = jest.mocked(getAppInfo);
const openPage = jest.mocked(openLegalPage);

beforeEach(() => {
  settingsStore.setState(defaultAudioPrefs);
  jest.restoreAllMocks();
  jest.clearAllMocks();
  appInfo.mockReturnValue({ version: '1.0.0', build: '7', isExpoGo: false, isE2eBuild: false });
  openPage.mockResolvedValue(undefined);
  LEGAL_URLS.privacy = null;
  LEGAL_URLS.terms = null;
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

describe('SettingsScreen About group (AC-6, AC-7)', () => {
  it('shows only the version line while both legal URLs are null', async () => {
    await renderSheet();
    expect(screen.getByRole('header', { name: 'About' })).toBeOnTheScreen();
    expect(screen.queryByTestId('setting-privacy')).toBeNull();
    expect(screen.queryByTestId('setting-terms')).toBeNull();
    expect(screen.getByTestId('settings-version')).toHaveTextContent('Blitz Deck 1.0.0 (build 7)');
  });

  it('hides a row whose URL is not https', async () => {
    LEGAL_URLS.privacy = 'http://example.com/privacy';
    await renderSheet();
    expect(screen.queryByTestId('setting-privacy')).toBeNull();
  });

  it('shows each https row as a link that plays tap and opens its page', async () => {
    const cue = jest.spyOn(pressCue, 'playPressCue').mockImplementation(() => undefined);
    LEGAL_URLS.privacy = 'https://example.com/privacy';
    LEGAL_URLS.terms = 'https://example.com/terms';
    await renderSheet();
    const user = userEvent.setup();

    const privacy = screen.getByRole('link', { name: 'Privacy policy' });
    expect(privacy.props.testID).toBe('setting-privacy');
    await user.press(privacy);
    expect(cue).toHaveBeenCalledWith('tap');
    expect(openPage).toHaveBeenLastCalledWith('privacy');

    const terms = screen.getByRole('link', { name: 'Terms of use' });
    expect(terms.props.testID).toBe('setting-terms');
    await user.press(terms);
    expect(openPage).toHaveBeenLastCalledWith('terms');
    expect(openPage).toHaveBeenCalledTimes(2);
  });

  it('opens one browser for a tap burst, and reopens once the page settles', async () => {
    let settle!: () => void;
    openPage.mockImplementationOnce(() => new Promise<void>((resolve) => (settle = resolve)));
    LEGAL_URLS.privacy = 'https://example.com/privacy';
    LEGAL_URLS.terms = 'https://example.com/terms';
    await renderSheet();
    const user = userEvent.setup();

    await user.press(screen.getByTestId('setting-privacy'));
    await user.press(screen.getByTestId('setting-privacy'));
    await user.press(screen.getByTestId('setting-terms'));
    expect(openPage).toHaveBeenCalledTimes(1);

    await act(async () => settle());
    await user.press(screen.getByTestId('setting-terms'));
    expect(openPage).toHaveBeenCalledTimes(2);
  });

  it('shows the version without a build in Expo Go', async () => {
    appInfo.mockReturnValue({ version: '1.0.0', build: '310', isExpoGo: true, isE2eBuild: false });
    await renderSheet();
    expect(screen.getByTestId('settings-version')).toHaveTextContent('Blitz Deck 1.0.0');
    expect(screen.getByTestId('settings-version')).not.toHaveTextContent(/build/);
  });
});
