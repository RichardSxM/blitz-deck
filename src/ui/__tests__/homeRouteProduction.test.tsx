// The scaffold Home route in the production variant (spec 0005, AC-13): the dev only
// difficulty buttons are gone and Play stays. homeRoute.test.tsx covers the dev variant.
// Lives here, not in src/app/, so Expo Router never treats it as a route.
import { render, screen } from '@testing-library/react-native';

import Home from '@/app/index';

const mockPush = jest.fn();

// Home reads the variant when its module loads (before any test code runs), so the value
// sits inside the hoisted factory and each variant gets its own test file.
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appVariant: 'production' } } },
}));
jest.mock('expo-router', () => ({ router: { push: (to: unknown) => mockPush(to) } }));
jest.mock('@/services/sentry', () => ({
  sentryEnabled: false,
  sendTestError: jest.fn(),
  throwTestCrash: jest.fn(),
}));

describe('Home route in production', () => {
  it('hides every difficulty button, and keeps Play', async () => {
    await render(<Home />);

    for (const id of ['play-easy', 'play-normal', 'play-hard']) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
    expect(screen.getByTestId('play-button')).toBeTruthy();
  });
});
