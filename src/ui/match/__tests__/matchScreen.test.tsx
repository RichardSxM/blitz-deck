// Spec 0004, AC-1, AC-2, AC-5, AC-6, AC-13 (build task 3 smoke): the real match screen deals,
// is playable to the end by pressing its controls, shows the result, and rematches. Card motion
// runs on the UI thread and is checked on device (verify.md), not here.
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import type { MatchMode } from '@/match/params';
import { createMatchRunner, type MatchRunner } from '@/match/runner';
import { initialMatchState, matchStore } from '@/stores/matchStore';

import { MatchScreen } from '../MatchScreen';
import { tapGesture } from '@/render/table/__tests__/support/tap';

jest.mock('@/render/effects/TableBackground', () => ({ TableBackground: () => null }));
jest.mock('@/render/effects/SlamFx', () => ({ SlamFx: () => null }));
jest.mock('@/render/effects/BombBlast', () => ({ BombBlast: () => null }));
jest.mock('@/render/effects/WinBurst', () => ({ WinBurst: () => null }));

function makeRunner(seed: number, mode: MatchMode = 'classic'): MatchRunner {
  matchStore.setState(initialMatchState, true);
  let next = seed;
  return createMatchRunner(
    { seats: 4, mode, difficulty: 'normal', seed },
    {
      clock: () => performance.now(),
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
      randomSeed: () => ++next,
      store: matchStore,
      report: (error) => {
        throw error;
      },
    },
  );
}

/** The app's root layout wraps every screen in a gesture root (the hand's flick needs it). */
function inRoot(ui: ReactElement): ReactElement {
  return <GestureHandlerRootView style={{ flex: 1 }}>{ui}</GestureHandlerRootView>;
}

async function advance(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
}

/** One human decision by pressing what a player would press. Returns false when idle. */
async function humanPress(): Promise<boolean> {
  const { view, hints, overlay } = matchStore.getState();
  if (!view || !hints || view.phase === 'over') return false;
  const press = async (testID: string) => {
    await act(async () => {
      fireEvent.press(screen.getByTestId(testID));
    });
  };
  if (
    view.hand.length === 1 &&
    !view.calledBlitz &&
    view.blitzDeadlines.some((w) => w.seat === 0)
  ) {
    await press('blitz-button');
    return true;
  }
  if (view.current !== 0 || view.turn.stage === 'awaitingSettle') return false;
  if (overlay === 'colorPicker') {
    await press('color-b');
    return true;
  }
  const card = hints.playable[0];
  if (card !== undefined) {
    if (view.hand.length === 2 && !matchStore.getState().blitzArmed) await press('blitz-button');
    await tapGesture(`card-tap-${card}`);
    return true;
  }
  if (hints.canDraw) {
    await tapGesture('draw-pile-tap');
    return true;
  }
  if (hints.canKeep) {
    await press('keep-button');
    return true;
  }
  return false;
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('MatchScreen', () => {
  it('shows your Blitz Meter in Blitz only, and keeps the mode through restart (spec 0007)', async () => {
    const blitz = makeRunner(41, 'blitz');
    const first = await render(inRoot(<MatchScreen runner={blitz} onHome={jest.fn()} />));
    await advance(2000);
    const meter = screen.getByTestId('blitz-meter');
    expect(meter.props.accessibilityValue).toMatchObject({ min: 0, max: 5, now: 0 });
    await act(async () => blitz.restart());
    await advance(2000);
    expect(matchStore.getState().mode).toBe('blitz');
    expect(screen.getByTestId('blitz-meter')).toBeTruthy();
    await first.unmount();

    const classic = makeRunner(41, 'classic');
    await render(inRoot(<MatchScreen runner={classic} onHome={jest.fn()} />));
    await advance(2000);
    expect(matchStore.getState().view?.meter).toBe(0);
    expect(screen.queryByTestId('blitz-meter')).toBeNull();
  }, 30_000);

  it('deals a 4 seat table with your hand, piles, chips and BLITZ!', async () => {
    const runner = makeRunner(42);
    await render(inRoot(<MatchScreen runner={runner} onHome={jest.fn()} />));
    await advance(2000);

    const { view, status } = matchStore.getState();
    expect(status).toBe('playing');
    for (const id of view?.hand ?? []) expect(screen.getByTestId(`card-${id}`)).toBeTruthy();
    expect(screen.getByTestId('draw-pile')).toBeTruthy();
    expect(screen.getByTestId(`card-${view?.topCard}`)).toBeTruthy();
    const meta = matchStore.getState().seatMeta;
    for (const seat of [1, 2, 3]) {
      const chip = screen.getByTestId(`opponent-chip-${seat}`);
      // Each opponent chip names its rival and style tag (spec 0005, AC-3).
      expect(chip.props.accessibilityLabel).toMatch(
        new RegExp(`^${meta[seat]!.name}, ${meta[seat]!.tag}, \\d+ cards?`),
      );
    }
    expect(new Set(meta.slice(1).map((m) => m.tag))).toEqual(
      new Set(['Aggro', 'Careful', 'Chaos']),
    );
    expect(screen.getByTestId('player-chip-0')).toBeTruthy();
    expect(screen.getByTestId('blitz-button')).toBeTruthy();
    runner.dispose();
    // The first full table render on a cold worker can pass 5 s on a slow machine.
  }, 30_000);

  it('plays a full match by pressing controls, shows the result, and rematches', async () => {
    const runner = makeRunner(7);
    const onHome = jest.fn();
    await render(inRoot(<MatchScreen runner={runner} onHome={onHome} />));
    await advance(2000);

    for (let i = 0; i < 3000 && matchStore.getState().status !== 'over'; i++) {
      await humanPress();
      await advance(300);
    }
    expect(matchStore.getState().status).toBe('over');

    await advance(1600);
    expect(screen.getByTestId('result-panel')).toBeTruthy();
    const result = matchStore.getState().result;
    for (const row of result?.rows ?? []) {
      expect(screen.getByTestId(`result-row-${row.seat}`)).toBeTruthy();
    }

    await act(async () => {
      fireEvent.press(screen.getByTestId('rematch-button'));
    });
    await advance(2000);
    expect(matchStore.getState().status).toBe('playing');
    expect(screen.queryByTestId('result-panel')).toBeNull();

    await act(async () => {
      runner.dispose();
    });
    expect(onHome).not.toHaveBeenCalled();
  }, 120_000);

  it('pauses, confirms restart and quit once, and resumes where it left off', async () => {
    const runner = makeRunner(11);
    const onHome = jest.fn();
    await render(inRoot(<MatchScreen runner={runner} onHome={onHome} />));
    await advance(2000);
    const press = async (testID: string) => {
      await act(async () => {
        fireEvent.press(screen.getByTestId(testID));
      });
    };

    const before = matchStore.getState().view;
    await press('pause-button');
    expect(matchStore.getState().status).toBe('paused');
    expect(screen.getByTestId('pause-overlay')).toBeTruthy();
    expect(screen.queryByTestId('pause-button')).toBeNull();

    // Nothing moves while paused, however long it lasts.
    await advance(10_000);
    expect(matchStore.getState().view).toBe(before);

    // Restart asks first; Cancel goes back.
    await press('restart-button');
    expect(screen.getByTestId('confirm-restart')).toBeTruthy();
    await press('cancel-confirm-button');
    expect(screen.getByTestId('resume-button')).toBeTruthy();

    // Quit asks first, then goes home.
    await press('quit-button');
    await press('confirm-quit-button');
    expect(onHome).toHaveBeenCalledTimes(1);

    // (The real route unmounts here; with a mock `onHome` the confirm step is still open.)
    await press('cancel-confirm-button');
    await press('resume-button');
    expect(matchStore.getState().status).toBe('playing');
    expect(screen.queryByTestId('pause-overlay')).toBeNull();

    // Restart deals a new match after its confirmation.
    await press('pause-button');
    await press('restart-button');
    await press('confirm-restart-button');
    expect(matchStore.getState().status).toBe('dealing');
    expect(screen.queryByTestId('pause-overlay')).toBeNull();

    await act(async () => {
      runner.dispose();
    });
    // A full table render on a loaded worker (the arena suites run alongside) can pass 5 s.
  }, 30_000);

  it('shows the dev peek from the pause overlay outside production', async () => {
    const runner = makeRunner(13);
    await render(inRoot(<MatchScreen runner={runner} onHome={jest.fn()} />));
    await advance(2000);
    await act(async () => {
      fireEvent.press(screen.getByTestId('pause-button'));
    });
    expect(screen.getByTestId('pause-dev-tools')).toBeTruthy();
    expect(screen.getByTestId('jank-meter')).toBeTruthy();
    await act(async () => {
      runner.dispose();
    });
  }, 30_000);
});
