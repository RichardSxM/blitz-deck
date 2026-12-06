// Spec 0014 AC-2: the shared close rule. `goHome` goes back when there is history, else
// replaces with Home. The match, the tutorial, the character picker, Settings and the gallery
// all close through it, so it is pinned here on its own, not only through one route.
import { goHome } from '../navigation';

const mockRouter = {
  back: jest.fn(),
  replace: jest.fn(),
  canGoBack: jest.fn(() => true),
};

jest.mock('expo-router', () => ({
  router: {
    back: () => mockRouter.back(),
    replace: (to: unknown) => mockRouter.replace(to),
    canGoBack: () => mockRouter.canGoBack(),
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
});

describe('goHome', () => {
  it('goes back once, and never replaces, when there is history', () => {
    mockRouter.canGoBack.mockReturnValue(true);

    goHome();

    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('replaces with Home, and never goes back, when opened cold', () => {
    mockRouter.canGoBack.mockReturnValue(false);

    goHome();

    expect(mockRouter.replace).toHaveBeenCalledTimes(1);
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('asks for the history on every call, so a later call can take the other branch', () => {
    mockRouter.canGoBack.mockReturnValueOnce(false).mockReturnValueOnce(true);

    goHome();
    goHome();

    expect(mockRouter.canGoBack).toHaveBeenCalledTimes(2);
    expect(mockRouter.replace).toHaveBeenCalledTimes(1);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });
});
