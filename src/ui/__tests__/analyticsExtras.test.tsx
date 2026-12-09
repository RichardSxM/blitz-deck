// Spec 0017 AC-11: the extra events. `$screen` follows a fixed route table and fires on a path or
// `replay` change; the first `home` after a yes follows `analytics_enabled`; Sound group toggles
// send `setting_changed` (the privacy toggles never do); the picker sends opened and picked.
import { act, render, screen, userEvent } from '@testing-library/react-native';
import { Text } from 'react-native';

import CharactersSheet from '@/app/characters';
import * as analytics from '@/services/analytics';
import { defaultPrivacy, privacyStore } from '@/stores/privacyStore';
import { resetProfileForTests } from '@/stores/profileStore';
import { defaultAudioPrefs, settingsStore } from '@/stores/settingsStore';
import { CharacterPicker } from '@/ui/home/CharacterPicker';
import { screenFor, useScreenTracking } from '@/ui/screenTracking';
import { SettingsScreen } from '@/ui/settings/SettingsScreen';

const mockRoute: { pathname: string; params: Record<string, string> } = {
  pathname: '/',
  params: {},
};

jest.mock('expo-router', () => ({
  usePathname: () => mockRoute.pathname,
  useGlobalSearchParams: () => mockRoute.params,
  useFocusEffect: () => undefined,
  router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true, replace: jest.fn() },
}));
jest.mock('@/services/appInfo', () => ({
  getAppInfo: () => ({ version: '1.0.0', build: '7', isExpoGo: false, isE2eBuild: false }),
}));

/** Every `[analytics] <name>` the dev build logged, in order. */
let logged: string[] = [];

beforeEach(() => {
  jest.restoreAllMocks();
  privacyStore.setState({
    ...defaultPrivacy,
    analytics: 'granted',
    consentVersion: 1,
    answeredAt: 1,
  });
  settingsStore.setState(defaultAudioPrefs);
  resetProfileForTests();
  // A dev build without the send flag: every call that passes the gate is logged, nothing sent.
  analytics.resetAnalyticsForTests({ key: null, sending: false });
  logged = [];
  jest.spyOn(console, 'log').mockImplementation((first: unknown, props: unknown) => {
    if (typeof first === 'string' && first.startsWith('[analytics] ')) {
      const name = first.slice('[analytics] '.length);
      logged.push(
        name === '$screen' ? `$screen:${(props as { $screen_name: string }).$screen_name}` : name,
      );
    }
  });
  mockRoute.pathname = '/';
  mockRoute.params = {};
});

describe('the screen table', () => {
  it.each([
    ['/', undefined, 'home'],
    ['/profile', undefined, 'profile'],
    ['/settings', undefined, 'settings'],
    ['/characters', undefined, 'characters'],
    ['/tutorial', '1', 'how_to_play'],
    ['/tutorial', undefined, null],
    ['/match', undefined, null],
    ['/consent', undefined, null],
    ['/dev/gallery', undefined, null],
  ] as const)('%s (replay %s) maps to %s', (path, replay, name) => {
    expect(screenFor(path, replay)).toBe(name);
  });
});

function Tracker() {
  useScreenTracking();
  return <Text>tracker</Text>;
}

describe('useScreenTracking', () => {
  it('sends on each path or replay change, and nothing for unmapped routes', async () => {
    const view = await render(<Tracker />);
    mockRoute.pathname = '/match';
    await view.rerender(<Tracker />);
    mockRoute.pathname = '/tutorial';
    await view.rerender(<Tracker />);
    mockRoute.params = { replay: '1' };
    await view.rerender(<Tracker />);
    mockRoute.pathname = '/';
    mockRoute.params = {};
    await view.rerender(<Tracker />);
    expect(logged).toEqual(['$screen:home', '$screen:how_to_play', '$screen:home']);
  });

  it('sends nothing before a yes', async () => {
    privacyStore.setState({ ...defaultPrivacy });
    await render(<Tracker />);
    expect(logged).toEqual([]);
  });

  it('after "Sure", the return to / sends analytics_enabled, then $screen home', async () => {
    privacyStore.setState({ ...defaultPrivacy });
    mockRoute.pathname = '/consent';
    const view = await render(<Tracker />);
    await act(async () => analytics.answerAnalytics(true));
    mockRoute.pathname = '/';
    await view.rerender(<Tracker />);
    expect(logged).toEqual(['analytics_enabled', '$screen:home']);
  });
});

describe('setting_changed', () => {
  it('goes out for the Sound group toggles, never for the privacy toggles', async () => {
    await render(<SettingsScreen onClose={jest.fn()} onHowToPlay={jest.fn()} />);
    const user = userEvent.setup();
    await user.press(screen.getByTestId('setting-music'));
    await user.press(screen.getByTestId('setting-haptics'));
    await user.press(screen.getByTestId('setting-crash-reports'));
    expect(logged).toEqual(['setting_changed', 'setting_changed']);
    expect(console.log).toHaveBeenCalledWith('[analytics] setting_changed', {
      setting: 'music',
      value: false,
    });
    expect(console.log).toHaveBeenCalledWith('[analytics] setting_changed', {
      setting: 'haptics',
      value: false,
    });
  });
});

describe('the picker events', () => {
  it('the /characters route sends character_picker_opened once on mount', async () => {
    const view = await render(<CharactersSheet />);
    await view.rerender(<CharactersSheet />);
    expect(logged).toEqual(['character_picker_opened']);
  });

  it('a pick sends character_picked with the confirmed pick', async () => {
    const onDone = jest.fn();
    await render(<CharacterPicker onDone={onDone} />);
    await userEvent.setup().press(screen.getByTestId('character-ember'));
    expect(console.log).toHaveBeenCalledWith('[analytics] character_picked', {
      character: 'ember',
    });
    expect(onDone).toHaveBeenCalled();
  });
});
