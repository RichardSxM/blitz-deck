// AC-13: the dev only gallery route redirects home in the production variant and shows the
// gallery otherwise. Lives here, not in src/app/, so Expo Router never treats it as a route.
import { render } from '@testing-library/react-native';

import DesignGalleryScreen from '@/app/dev/design-gallery';

let mockVariant: string | undefined;
const mockRedirect = jest.fn((_props: { href: string }) => null);
const mockGallery = jest.fn(() => null);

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
}));
jest.mock('@/ui/gallery/DesignGallery', () => ({ DesignGallery: () => mockGallery() }));

beforeEach(() => jest.clearAllMocks());

describe('design gallery route', () => {
  it('redirects home in production', async () => {
    mockVariant = 'production';
    await render(<DesignGalleryScreen />);

    expect(mockRedirect).toHaveBeenCalledWith({ href: '/' });
    expect(mockGallery).not.toHaveBeenCalled();
  });

  it.each(['development', 'preview', undefined])('shows the gallery for %p', async (variant) => {
    mockVariant = variant;
    await render(<DesignGalleryScreen />);

    expect(mockGallery).toHaveBeenCalled();
    expect(mockRedirect).not.toHaveBeenCalled();
  });
});
