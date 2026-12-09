// The Home route (spec 0006, AC-4, AC-6): Play pushes `/match` with the lit setup and no seed,
// a tap burst pushes once, the guard reopens on focus, and a throwing push never locks Play.
// Lives here, not in src/app/, so Expo Router never treats it as a route.
import { act, render, screen, userEvent } from '@testing-library/react-native';

import { StyleSheet } from 'react-native';

import Home from '@/app/index';
import * as ads from '@/services/ads';
import { reportError } from '@/services/sentry';
import { defaultPrivacy, privacyStore } from '@/stores/privacyStore';
import { resetSetupForTests } from '@/stores/setupStore';
import { tutorialStore } from '@/stores/tutorialStore';
import { resetConsentPresentedForTests } from '@/ui/privacy/consentGate';
import { size } from '@/ui/theme';

const mockPush = jest.fn();
const mockFocus: { current: (() => void) | null } = { current: null };

// The variant is read when `variant.ts` loads, so it sits in the hoisted factory and each
// variant gets its own test file.
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appVariant: 'development' } } },
}));
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    router: { push: (to: unknown) => mockPush(to) },
    // Runs on mount like a first focus, and lets a test focus home again.
    useFocusEffect: (effect: () => void) => {
      mockFocus.current = effect;
      useEffect(effect, [effect]);
    },
  };
});
jest.mock('@/render/effects/TableBackground', () => ({ TableBackground: () => null }));
jest.mock('@/render/effects/SlamFx', () => ({ SlamFx: () => null }));
jest.mock('@/render/effects/BombBlast', () => ({ BombBlast: () => null }));
jest.mock('@/services/sentry', () => ({
  sentryEnabled: false,
  sendTestError: jest.fn(),
  throwTestCrash: jest.fn(),
  reportError: jest.fn(),
}));

beforeEach(() => {
  jest.clearAllMocks();
  resetSetupForTests();
  // Spec 0013 AC-20: these tests are about the match; the tutorial is already done.
  tutorialStore.setState({ status: 'done', nextDrill: null, outcome: 'finished' });
  // Spec 0017: consent is already answered, so the card stays out of the way.
  privacyStore.setState({
    ...defaultPrivacy,
    analytics: 'denied',
    consentVersion: 1,
    answeredAt: 1,
  });
  resetConsentPresentedForTests();
});

describe('the consent card (spec 0017 AC-1)', () => {
  beforeEach(() => privacyStore.setState({ ...defaultPrivacy }));

  it('is pushed on the first focus while unanswered, before anything else opens', async () => {
    await render(<Home />);
    expect(mockPush).toHaveBeenCalledWith('/consent');
    expect(mockPush).toHaveBeenCalledTimes(1);

    // A Play tap while the push is pending does nothing.
    await userEvent.setup().press(screen.getByTestId('play-button'));
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it('is not pushed again by the focus that follows closing it', async () => {
    await render(<Home />);
    mockPush.mockClear();
    await act(async () => mockFocus.current?.());
    expect(mockPush).not.toHaveBeenCalled();
    // And Home works again.
    await userEvent.setup().press(screen.getByTestId('play-button'));
    expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/match' }));
  });

  it('asks again after a yes to an older consent version', async () => {
    privacyStore.setState({ analytics: 'granted', consentVersion: 0 as never, answeredAt: 1 });
    await render(<Home />);
    expect(mockPush).toHaveBeenCalledWith('/consent');
  });

  it('never asks after a no', async () => {
    privacyStore.setState({ analytics: 'denied', consentVersion: 1, answeredAt: 1 });
    await render(<Home />);
    expect(mockPush).not.toHaveBeenCalledWith('/consent');
  });

  it('clears both guards and reports when the push throws', async () => {
    mockPush.mockImplementationOnce(() => {
      throw new Error('no navigator');
    });
    await render(<Home />);
    expect(reportError).toHaveBeenCalledWith(expect.any(Error), {
      area: 'home',
      action: 'consent',
    });
    // Play is not locked, and the next focus tries the card again.
    await act(async () => mockFocus.current?.());
    expect(mockPush).toHaveBeenLastCalledWith('/consent');
  });
});

describe("Google's ad consent form (spec 0018 AC-3)", () => {
  it('is tried on focus once the #17 card is answered', async () => {
    const form = jest.spyOn(ads, 'maybeShowConsentForm').mockResolvedValue();
    await render(<Home />);
    expect(form).toHaveBeenCalledTimes(1);
    form.mockRestore();
  });

  it('is skipped while the #17 card is opening, and tried on the focus after it closes', async () => {
    privacyStore.setState({ ...defaultPrivacy });
    const form = jest.spyOn(ads, 'maybeShowConsentForm').mockResolvedValue();
    await render(<Home />);
    expect(mockPush).toHaveBeenCalledWith('/consent');
    expect(form).not.toHaveBeenCalled();
    // The card answered, then Home focuses again.
    privacyStore.setState({ analytics: 'denied', consentVersion: 1, answeredAt: 1 });
    await act(async () => mockFocus.current?.());
    expect(form).toHaveBeenCalledTimes(1);
    form.mockRestore();
  });
});

describe('Home route', () => {
  it.each([
    ['new', null],
    ['inProgress', 'basics'],
  ] as const)(
    'opens the tutorial from Play while it is %s (spec 0013 AC-11)',
    async (status, next) => {
      tutorialStore.setState({ status, nextDrill: next, outcome: null });
      await render(<Home />);

      await userEvent.setup().press(screen.getByTestId('play-button'));

      expect(mockPush).toHaveBeenCalledWith('/tutorial');
      expect(mockPush).toHaveBeenCalledTimes(1);
    },
  );

  it('opens the match from Play once the tutorial was skipped (spec 0013 AC-11)', async () => {
    tutorialStore.setState({ status: 'done', nextDrill: null, outcome: 'skipped' });
    await render(<Home />);

    await userEvent.setup().press(screen.getByTestId('play-button'));

    expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/match' }));
  });

  it('opens a 4 seat Normal table from Play on a cold launch', async () => {
    await render(<Home />);

    await userEvent.setup().press(screen.getByTestId('play-button'));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/match',
      params: { seats: '4', difficulty: 'normal', mode: 'blitz', character: 'random' },
    });
  });

  it('opens the table the chips set up', async () => {
    const user = userEvent.setup();
    await render(<Home />);

    await user.press(screen.getByTestId('mode-classic'));
    await user.press(screen.getByTestId('rivals-1'));
    await user.press(screen.getByTestId('difficulty-hard'));
    await user.press(screen.getByTestId('play-button'));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/match',
      params: { seats: '2', difficulty: 'hard', mode: 'classic', character: 'random' },
    });
  });

  it('pushes once for a burst of taps, and again after home regains focus', async () => {
    await render(<Home />);
    const play = screen.getByTestId('play-button');

    const user = userEvent.setup();
    for (let i = 0; i < 3; i++) await user.press(play);
    expect(mockPush).toHaveBeenCalledTimes(1);

    await act(async () => mockFocus.current?.());
    await user.press(play);
    expect(mockPush).toHaveBeenCalledTimes(2);
  });

  it('reopens Play at once when the push throws', async () => {
    mockPush.mockImplementationOnce(() => {
      throw new Error('navigation failed');
    });
    const user = userEvent.setup();
    await render(<Home />);

    await user.press(screen.getByTestId('play-button'));
    await user.press(screen.getByTestId('play-button'));

    expect(mockPush).toHaveBeenCalledTimes(2);
  });

  it.each(['new', 'done'] as const)(
    'opens the drill list from How to play while the tutorial is %s (spec 0013 AC-15)',
    async (status) => {
      tutorialStore.setState(
        status === 'done'
          ? { status, nextDrill: null, outcome: 'finished' }
          : { status, nextDrill: null, outcome: null },
      );
      await render(<Home />);
      const link = screen.getByTestId('how-to-play-link');
      expect(link.props.accessibilityRole).toBe('link');

      await userEvent.setup().press(link);

      expect(mockPush).toHaveBeenCalledWith({ pathname: '/tutorial', params: { replay: '1' } });
      expect(mockPush).toHaveBeenCalledTimes(1);
    },
  );

  it.each(['new', 'done'] as const)(
    'shows the Settings gear and opens /settings while the tutorial is %s (spec 0014 AC-1)',
    async (status) => {
      tutorialStore.setState(
        status === 'done'
          ? { status, nextDrill: null, outcome: 'finished' }
          : { status, nextDrill: null, outcome: null },
      );
      await render(<Home />);
      const gear = screen.getByRole('button', { name: 'Settings' });
      expect(gear.props.testID).toBe('settings-button');
      const style = StyleSheet.flatten(gear.props.style);
      expect(style.width).toBeGreaterThanOrEqual(size.hit.min);
      expect(style.height).toBeGreaterThanOrEqual(size.hit.min);
      expect(style.position).toBe('absolute');

      await userEvent.setup().press(gear);

      expect(mockPush).toHaveBeenCalledWith('/settings');
      expect(mockPush).toHaveBeenCalledTimes(1);
    },
  );

  it('shares the Play guard with the gear: a burst opens one sheet, Play waits for focus', async () => {
    const user = userEvent.setup();
    await render(<Home />);
    const gear = screen.getByTestId('settings-button');

    for (let i = 0; i < 3; i++) await user.press(gear);
    await user.press(screen.getByTestId('play-button'));
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith('/settings');

    await act(async () => mockFocus.current?.());
    await user.press(screen.getByTestId('play-button'));
    expect(mockPush).toHaveBeenCalledTimes(2);
  });

  it('reopens the guard and reports when the Settings push throws', async () => {
    const error = new Error('navigation failed');
    mockPush.mockImplementationOnce(() => {
      throw error;
    });
    const user = userEvent.setup();
    await render(<Home />);

    await user.press(screen.getByTestId('settings-button'));
    await user.press(screen.getByTestId('settings-button'));

    expect(mockPush).toHaveBeenCalledTimes(2);
    expect(reportError).toHaveBeenCalledWith(error, { area: 'home', action: 'settings' });
  });

  it('keeps the dev tools below Play and drops the old difficulty buttons', async () => {
    await render(<Home />);

    expect(screen.getByTestId('home-dev-tools')).toBeTruthy();
    for (const id of ['play-easy', 'play-normal', 'play-hard']) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
  });
});
