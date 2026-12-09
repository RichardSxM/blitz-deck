// Spec 0018 AC-17: `/dev/ads` uses the same production redirect as the other dev routes, and its
// one tap seed makes the next results exit eligible for a forced ad.
import { fireEvent, render, screen } from '@testing-library/react-native';

import DevAdsScreen from '@/app/dev/ads';
import { adStore, defaultAds } from '@/stores/adStore';
import { setKeyValueForTests } from '@/stores/persist';
import { profileStore, resetProfileForTests } from '@/stores/profileStore';
import { purchaseStore } from '@/stores/purchaseStore';

let mockVariant: string | undefined;
const mockRedirect = jest.fn((_props: { href: string }) => null);

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return { extra: { appVariant: mockVariant } };
    },
  },
}));
jest.mock('expo-router', () => ({
  Redirect: (props: { href: string }) => mockRedirect(props),
  router: { replace: jest.fn() },
}));

beforeEach(() => {
  jest.clearAllMocks();
  setKeyValueForTests(null);
  resetProfileForTests();
  adStore.setState({ ...defaultAds, lastAdAt: 123 });
});

describe('the dev ads route', () => {
  it('redirects home in production', async () => {
    mockVariant = 'production';
    await render(<DevAdsScreen />);
    expect(mockRedirect).toHaveBeenCalledWith({ href: '/' });
    expect(screen.queryByTestId('dev-ads')).toBeNull();
  });

  it('seeds eligibility in one tap, and clears Remove ads', async () => {
    mockVariant = 'development';
    purchaseStore.getState().markOwned(1);
    await render(<DevAdsScreen />);
    await fireEvent.press(screen.getByTestId('dev-ads-seed'));
    expect(adStore.getState()).toMatchObject({ sessions: 2, matchesSinceAd: 2, lastAdAt: null });
    expect(profileStore.getState().stats.matches).toBe(3);
    await fireEvent.press(screen.getByTestId('dev-ads-clear-purchase'));
    expect(purchaseStore.getState().adsRemoved).toBe(false);
  });
});
