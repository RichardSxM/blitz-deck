// The scaffold Home route (spec 0004, AC-1, and spec 0005, AC-2 and AC-13): Play opens a
// 4 seat table, and the dev only Easy, Normal and Hard buttons open it at that difficulty.
// Lives here, not in src/app/, so Expo Router never treats it as a route.
import { render, screen, userEvent } from '@testing-library/react-native';

import Home from '@/app/index';

const mockPush = jest.fn();

// Home reads the variant when its module loads (before any test code runs), so the value
// sits inside the hoisted factory and each variant gets its own test file.
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appVariant: 'development' } } },
}));
jest.mock('expo-router', () => ({ router: { push: (to: unknown) => mockPush(to) } }));
jest.mock('@/services/sentry', () => ({
  sentryEnabled: false,
  sendTestError: jest.fn(),
  throwTestCrash: jest.fn(),
}));

beforeEach(() => jest.clearAllMocks());

describe('Home route', () => {
  it('opens a 4 seat table with no difficulty from Play', async () => {
    await render(<Home />);

    await userEvent.setup().press(screen.getByTestId('play-button'));

    expect(mockPush).toHaveBeenCalledWith({ pathname: '/match', params: { seats: '4' } });
  });

  it.each([
    ['play-easy', 'Play Easy', 'easy'],
    ['play-normal', 'Play Normal', 'normal'],
    ['play-hard', 'Play Hard', 'hard'],
  ])('%s reads "%s" and opens the table at %s', async (testID, label, difficulty) => {
    await render(<Home />);

    const button = screen.getByRole('button', { name: label });
    expect(button).toBe(screen.getByTestId(testID));
    await userEvent.setup().press(button);

    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/match',
      params: { seats: '4', difficulty },
    });
  });
});
