// Spec 0014 AC-2, AC-5: the `/settings` route keeps the menu music, swaps itself for the drill
// list on How to play, and closes with the shared `goHome` rule. Lives here, not in src/app/,
// so Expo Router never treats it as a route.
import { render, screen, userEvent } from '@testing-library/react-native';

import SettingsSheet from '@/app/settings';
import { setMusicScene } from '@/services/audio';
import { tutorialStore } from '@/stores/tutorialStore';

const mockRouter = {
  back: jest.fn(),
  replace: jest.fn(),
  push: jest.fn(),
  canGoBack: jest.fn(() => true),
};

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    router: {
      back: () => mockRouter.back(),
      replace: (to: unknown) => mockRouter.replace(to),
      push: (to: unknown) => mockRouter.push(to),
      canGoBack: () => mockRouter.canGoBack(),
    },
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock('@/services/audio', () => ({
  setMusicScene: jest.fn(),
  playCue: jest.fn(),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockRouter.canGoBack.mockReturnValue(true);
});

describe('/settings route', () => {
  it('keeps the menu music', async () => {
    await render(<SettingsSheet />);
    expect(setMusicScene).toHaveBeenCalledWith('menu');
  });

  it('replaces itself with the drill list on How to play, writing no tutorial record', async () => {
    const before = tutorialStore.getState();
    await render(<SettingsSheet />);
    await userEvent.setup().press(screen.getByTestId('setting-how-to-play'));
    expect(mockRouter.replace).toHaveBeenCalledWith({
      pathname: '/tutorial',
      params: { replay: '1' },
    });
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(tutorialStore.getState()).toBe(before);
  });

  it('closes back to Home when there is history', async () => {
    await render(<SettingsSheet />);
    await userEvent.setup().press(screen.getByTestId('settings-close'));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('replaces with Home when opened cold', async () => {
    mockRouter.canGoBack.mockReturnValue(false);
    await render(<SettingsSheet />);
    await userEvent.setup().press(screen.getByTestId('settings-close'));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
    expect(mockRouter.back).not.toHaveBeenCalled();
  });
});
