// The `/tutorial` route (spec 0013 AC-15): `?replay=1`, or a done record, opens the drill list;
// a row replays that drill alone in replay mode and returns to the list when it ends; Done
// goes back, or Home with no history. The director and the table are stubbed: the headless
// suites cover them. Lives here, not in src/app/, so Expo Router never treats it as a route.
import { act, render, screen, userEvent } from '@testing-library/react-native';

import TutorialRoute from '@/app/tutorial';
import type { TutorialEnd } from '@/match/tutorial/director';
import { kvStorage } from '@/stores/persist';
import { resetSetupForTests, SETUP_KEY, setupStore } from '@/stores/setupStore';
import { tutorialStore } from '@/stores/tutorialStore';

const mockParams: { current: Record<string, string> } = { current: {} };
const mockRouter = { back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) };
const mockRuns: { mode: string; drill: string; onEnd: (end: TutorialEnd) => void }[] = [];

jest.mock('expo-router', () => ({
  router: {
    back: () => mockRouter.back(),
    replace: (to: unknown) => mockRouter.replace(to),
    canGoBack: () => mockRouter.canGoBack(),
  },
  useLocalSearchParams: () => mockParams.current,
}));
jest.mock('@/match/tutorial/useTutorial', () => ({
  useTutorial: (mode: string, drill: string, onEnd: (end: TutorialEnd) => void) => {
    mockRuns.push({ mode, drill, onEnd });
    return { runner: {}, key: 0, director: { leave: jest.fn() } };
  },
}));
jest.mock('@/ui/tutorial/TutorialScreen', () => ({ TutorialScreen: () => null }));
jest.mock('@/ui/match/ErrorPanel', () => ({ MatchCrashScreen: () => null }));
jest.mock('@/ui/useMusicScene', () => ({ useMusicScene: jest.fn() }));
jest.mock('@/render/effects/TableBackground', () => ({ TableBackground: () => null }));
jest.mock('@/services/sentry', () => ({ reportError: jest.fn(), addBreadcrumb: jest.fn() }));

const lastRun = () => mockRuns[mockRuns.length - 1];

beforeEach(() => {
  jest.clearAllMocks();
  mockRuns.length = 0;
  mockParams.current = {};
  mockRouter.canGoBack.mockReturnValue(true);
  resetSetupForTests();
  tutorialStore.setState({ status: 'new', nextDrill: null, outcome: null });
});

describe('/tutorial route (spec 0013 AC-15)', () => {
  it('starts a first run with no replay param while the tutorial is not done', async () => {
    await render(<TutorialRoute />);
    expect(screen.queryByTestId('drill-list')).toBeNull();
    expect(lastRun()).toMatchObject({ mode: 'first', drill: 'basics' });
  });

  it('resumes a first run at the saved drill', async () => {
    tutorialStore.setState({ status: 'inProgress', nextDrill: 'clock', outcome: null });
    await render(<TutorialRoute />);
    expect(lastRun()).toMatchObject({ mode: 'first', drill: 'clock' });
  });

  it.each(['finished', 'skipped'] as const)(
    'starts the real match against 2 Easy bots once the first run ends %s (AC-12)',
    async (end) => {
      setupStore.setState({ mode: 'classic', rivals: 3, difficulty: 'hard', character: 'ember' });
      await render(<TutorialRoute />);

      await act(async () => lastRun()?.onEnd(end));

      expect(setupStore.getState()).toMatchObject({
        mode: 'blitz',
        rivals: 2,
        difficulty: 'easy',
        character: 'ember',
      });
      expect(mockRouter.replace).toHaveBeenCalledWith({
        pathname: '/match',
        params: { seats: '3', difficulty: 'easy', mode: 'blitz', character: 'ember' },
      });
      expect(mockRouter.back).not.toHaveBeenCalled();
    },
  );

  it('remembers the first match setup, so Home reopens on it (spec 0014 AC-8)', async () => {
    setupStore.setState({ mode: 'classic', rivals: 3, difficulty: 'hard', character: 'ember' });
    await render(<TutorialRoute />);

    await act(async () => lastRun()?.onEnd('finished'));

    const saved = JSON.parse(kvStorage.getItem(SETUP_KEY) as string);
    expect(saved.state).toEqual({
      mode: 'blitz',
      rivals: 2,
      difficulty: 'easy',
      character: 'ember',
    });
  });

  it('goes Home when you leave a first run, with no match (AC-14)', async () => {
    await render(<TutorialRoute />);

    await act(async () => lastRun()?.onEnd('left'));

    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('keeps the first run on screen when the director writes progress mid run', async () => {
    await render(<TutorialRoute />);

    await act(async () =>
      tutorialStore.setState({ status: 'done', nextDrill: null, outcome: 'finished' }),
    );

    expect(screen.queryByTestId('drill-list')).toBeNull();
    expect(screen.getByTestId('tutorial-screen')).toBeTruthy();
  });

  it('titles the drill list as a header', async () => {
    mockParams.current = { replay: '1' };
    await render(<TutorialRoute />);
    expect(screen.getByRole('header', { name: 'How to play' })).toBeTruthy();
  });

  it.each([
    ['?replay=1', { replay: '1' }, 'new'],
    ['a done record', {}, 'done'],
  ] as const)('opens the drill list for %s', async (_, params, status) => {
    mockParams.current = params;
    tutorialStore.setState(
      status === 'done'
        ? { status, nextDrill: null, outcome: 'finished' }
        : { status, nextDrill: null, outcome: null },
    );
    await render(<TutorialRoute />);
    expect(screen.getByTestId('drill-list')).toBeTruthy();
    for (const id of ['basics', 'chains', 'slam', 'clock', 'bomb']) {
      expect(screen.getByTestId(`drill-row-${id}`)).toBeTruthy();
    }
    expect(mockRuns).toEqual([]);
  });

  it.each(['replayDone', 'left'] as const)(
    'replays one drill alone, then returns to the list on %s',
    async (end) => {
      mockParams.current = { replay: '1' };
      const before = tutorialStore.getState();
      await render(<TutorialRoute />);

      await userEvent.setup().press(screen.getByTestId('drill-row-slam'));
      expect(screen.queryByTestId('drill-list')).toBeNull();
      expect(screen.getByTestId('tutorial-screen')).toBeTruthy();
      expect(lastRun()).toMatchObject({ mode: 'replay', drill: 'slam' });

      await act(async () => lastRun()?.onEnd(end));
      expect(screen.getByTestId('drill-list')).toBeTruthy();
      expect(mockRouter.replace).not.toHaveBeenCalled();
      expect(mockRouter.back).not.toHaveBeenCalled();
      expect(tutorialStore.getState()).toEqual(before);
    },
  );

  it('Done goes back, or Home when there is no history', async () => {
    mockParams.current = { replay: '1' };
    await render(<TutorialRoute />);
    const user = userEvent.setup();

    await user.press(screen.getByTestId('drill-list-done'));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);

    mockRouter.canGoBack.mockReturnValue(false);
    await user.press(screen.getByTestId('drill-list-done'));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });

  it('labels each row with its name and about 30 seconds', async () => {
    mockParams.current = { replay: '1' };
    await render(<TutorialRoute />);
    expect(screen.getByTestId('drill-row-chains').props.accessibilityLabel).toBe(
      'Chains and powers, about 30 seconds',
    );
    expect(screen.getByTestId('drill-row-chains').props.accessibilityRole).toBe('button');
  });
});
