// The Home route in the production variant (spec 0006, AC-1, AC-8): no dev block and no
// ScrollView, while the setup chips and Play stay. homeRoute.test.tsx covers the dev variant.
// Lives here, not in src/app/, so Expo Router never treats it as a route.
import { render, screen } from '@testing-library/react-native';

import Home from '@/app/index';

// The variant is read when `variant.ts` loads, so it sits in the hoisted factory and each
// variant gets its own test file.
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appVariant: 'production' } } },
}));
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: jest.fn() }));
jest.mock('@/render/effects/TableBackground', () => ({ TableBackground: () => null }));
jest.mock('@/render/effects/SlamFx', () => ({ SlamFx: () => null }));
jest.mock('@/render/effects/BombBlast', () => ({ BombBlast: () => null }));
jest.mock('@/services/sentry', () => ({
  sentryEnabled: false,
  sendTestError: jest.fn(),
  throwTestCrash: jest.fn(),
  reportError: jest.fn(),
}));

describe('Home route in production', () => {
  it('shows the setup and Play with no dev block and no scrolling', async () => {
    await render(<Home />);

    expect(screen.queryByTestId('home-dev-tools')).toBeNull();
    expect(screen.queryByTestId('home-scroll')).toBeNull();
    for (const id of ['play-easy', 'play-normal', 'play-hard', 'open-design-gallery']) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
    // Spec 0014 AC-1: the Settings gear ships on every variant.
    for (const id of [
      'rivals-3',
      'difficulty-normal',
      'difficulty-hint',
      'play-button',
      'settings-button',
    ]) {
      expect(screen.getByTestId(id)).toBeTruthy();
    }
  });
});
