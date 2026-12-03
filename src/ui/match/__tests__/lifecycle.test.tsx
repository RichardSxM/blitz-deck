// Spec 0004, AC-12 and AC-14 (the glue around the runner): the back button pauses, or goes home
// once the match is over or broken; leaving the app pauses; the screen stays awake only while a
// match deals or plays. `useMatchRunner` creates the runner in an effect, clears the last match
// first, disposes on unmount or a new seed, and wires failures to the Sentry match report.
import * as Sentry from '@sentry/react-native';
import { act, renderHook } from '@testing-library/react-native';
import { AppState, BackHandler, type AppStateStatus } from 'react-native';

import { createMatchRunner, type MatchRunner, type MatchSetup } from '@/match/runner';
import { useMatchRunner } from '@/match/useMatchRunner';
import { setKeepAwake } from '@/services/keepAwake';
import { initialMatchState, matchStore, type MatchStatus } from '@/stores/matchStore';

import { useMatchLifecycle } from '../useMatchLifecycle';

jest.mock('@/services/keepAwake', () => ({ setKeepAwake: jest.fn() }));
jest.mock('@/match/runner', () => {
  const actual = jest.requireActual<typeof import('@/match/runner')>('@/match/runner');
  return { ...actual, createMatchRunner: jest.fn(actual.createMatchRunner) };
});

const keepAwake = setKeepAwake as jest.Mock;
const create = createMatchRunner as jest.Mock;

function fakeRunner() {
  return { pause: jest.fn() } as unknown as MatchRunner & { pause: jest.Mock };
}

/** Captures the handlers the hook registers, so a test can fire them like the OS would. */
function captureDeviceEvents() {
  const back: (() => boolean)[] = [];
  const app: ((state: AppStateStatus) => void)[] = [];
  const removeBack = jest.fn();
  const removeApp = jest.fn();
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_e, handler) => {
    back.push(handler as () => boolean);
    return { remove: removeBack };
  });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_e, handler) => {
    app.push(handler as (state: AppStateStatus) => void);
    return { remove: removeApp } as ReturnType<typeof AppState.addEventListener>;
  });
  return {
    pressBack: () => back.at(-1)?.(),
    appBecomes: (state: AppStateStatus) => app.at(-1)?.(state),
    removeBack,
    removeApp,
  };
}

async function setStatus(status: MatchStatus) {
  await act(async () => matchStore.setState({ status }));
}

beforeEach(() => {
  matchStore.setState(initialMatchState, true);
  keepAwake.mockClear();
  create.mockClear();
});
afterEach(() => jest.restoreAllMocks());

describe('useMatchLifecycle', () => {
  it('pauses on the back button while the match is playing, and swallows the press', async () => {
    const device = captureDeviceEvents();
    const runner = fakeRunner();
    const onHome = jest.fn();
    await setStatus('playing');
    await renderHook(() => useMatchLifecycle(runner, onHome));

    expect(device.pressBack()).toBe(true);
    expect(runner.pause).toHaveBeenCalledWith('back');
    expect(onHome).not.toHaveBeenCalled();
  });

  it.each(['over', 'error'] as const)(
    'goes home on the back button once the match is %s, so it never traps you',
    async (status) => {
      const device = captureDeviceEvents();
      const runner = fakeRunner();
      const onHome = jest.fn();
      await setStatus(status);
      await renderHook(() => useMatchLifecycle(runner, onHome));

      expect(device.pressBack()).toBe(true);
      expect(onHome).toHaveBeenCalledTimes(1);
      expect(runner.pause).not.toHaveBeenCalled();
    },
  );

  it('pauses when the app goes inactive or to the background, never when it comes back', async () => {
    const device = captureDeviceEvents();
    const runner = fakeRunner();
    await renderHook(() => useMatchLifecycle(runner, jest.fn()));

    device.appBecomes('inactive');
    device.appBecomes('background');
    device.appBecomes('active');
    expect(runner.pause.mock.calls).toEqual([['appState'], ['appState']]);
  });

  it('removes both listeners on unmount', async () => {
    const device = captureDeviceEvents();
    const { unmount } = await renderHook(() => useMatchLifecycle(fakeRunner(), jest.fn()));
    await unmount();
    expect(device.removeBack).toHaveBeenCalledTimes(1);
    expect(device.removeApp).toHaveBeenCalledTimes(1);
  });

  it('keeps the screen awake only while dealing or playing, and lets it sleep on unmount', async () => {
    captureDeviceEvents();
    await setStatus('paused');
    const { unmount } = await renderHook(() => useMatchLifecycle(fakeRunner(), jest.fn()));
    expect(keepAwake).toHaveBeenLastCalledWith(false);

    await setStatus('dealing');
    expect(keepAwake).toHaveBeenLastCalledWith(true);
    await setStatus('playing');
    expect(keepAwake).toHaveBeenLastCalledWith(true);
    await setStatus('over');
    expect(keepAwake).toHaveBeenLastCalledWith(false);

    await setStatus('playing');
    keepAwake.mockClear();
    await unmount();
    expect(keepAwake).toHaveBeenCalledWith(false);
  });
});

describe('useMatchRunner', () => {
  function created(i: number): MatchRunner {
    return create.mock.results[i]?.value as MatchRunner;
  }

  it('creates one runner for the requested table and seed, with the previous match cleared', async () => {
    await act(async () => matchStore.setState({ status: 'over', overlay: 'result' }));
    const { result } = await renderHook(() => useMatchRunner(4, 'hard', 'classic', 77));

    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0]?.[0]).toEqual({
      seats: 4,
      mode: 'classic',
      difficulty: 'hard',
      seed: 77,
      character: 'random',
    });
    expect(result.current).toBe(created(0));
    expect(matchStore.getState().overlay).toBe('none');
    expect(matchStore.getState().status).not.toBe('over');
  });

  it('leaves the seed out when none is given, so the runner draws a fresh one', async () => {
    await renderHook(() => useMatchRunner(3, 'normal', 'classic'));
    expect(create.mock.calls[0]?.[0]).toEqual({
      seats: 3,
      mode: 'classic',
      difficulty: 'normal',
      character: 'random',
    });
  });

  it('passes the mode and character through to the runner setup (spec 0007 AC-3, 0008 AC-11)', async () => {
    await renderHook(() => useMatchRunner(2, 'easy', 'blitz', 5, 'glitch'));
    expect(create.mock.calls[0]?.[0]).toEqual({
      seats: 2,
      mode: 'blitz',
      difficulty: 'easy',
      seed: 5,
      character: 'glitch',
    });
  });

  it('disposes the runner on unmount', async () => {
    const { unmount } = await renderHook(() => useMatchRunner(4, 'normal', 'blitz', 1));
    const dispose = jest.spyOn(created(0), 'dispose');
    await unmount();
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it('swaps in a new runner when the seed changes, disposing the old one', async () => {
    const { result, rerender } = await renderHook(
      ({ seed }: { seed: number }) => useMatchRunner(4, 'normal', 'classic', seed),
      { initialProps: { seed: 1 } },
    );
    const first = created(0);
    const dispose = jest.spyOn(first, 'dispose');

    await rerender({ seed: 2 });
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[1]?.[0]).toMatchObject({ seed: 2 });
    expect(result.current).toBe(created(1));
    expect(result.current).not.toBe(first);
  });

  it('sends runner failures to the Sentry match report', async () => {
    await renderHook(() => useMatchRunner(4, 'normal', 'classic', 9));
    const deps = create.mock.calls[0]?.[1] as Parameters<typeof createMatchRunner>[1];
    const capture = Sentry.captureException as jest.Mock;
    capture.mockClear();
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    const error = new Error('stuck');
    deps.report(error, {
      where: 'pump',
      seed: 9,
      setup: { seats: 4, mode: 'classic', difficulty: 'normal' } satisfies MatchSetup,
      engineVersion: 1,
      moves: [],
    });
    expect(capture).toHaveBeenCalledWith(
      error,
      expect.objectContaining({ attachments: [expect.objectContaining({ data: '[]' })] }),
    );
  });
});
