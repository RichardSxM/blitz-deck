// Spec 0004, AC-5, AC-13, AC-14 and AC-18: the Prism color picker's four spoken buttons and its
// cancel, the result panel's place by place rows (shared places), your stats, time and heading,
// and the glitch panel plus the crash screen that reports a render crash once.
import * as Sentry from '@sentry/react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { COLORS } from '@/engine';
import type { MatchRunner } from '@/match/runner';
import { initialMatchState, matchStore, type ResultSummary } from '@/stores/matchStore';
import { names } from '@/ui/theme';

import { ColorPicker } from '../ColorPicker';
import { ErrorPanel, MatchCrashScreen } from '../ErrorPanel';
import { PauseOverlay, tableLine } from '../PauseOverlay';
import { formatMatchTime, ordinal, ResultPanel, resultHeading } from '../ResultPanel';

function fakeRunner() {
  return { chooseColor: jest.fn(), cancelColor: jest.fn() } as unknown as MatchRunner & {
    chooseColor: jest.Mock;
    cancelColor: jest.Mock;
  };
}

beforeEach(() => {
  jest.useFakeTimers();
  matchStore.setState(initialMatchState, true);
});
afterEach(() => jest.useRealTimers());

describe('ColorPicker', () => {
  it('renders nothing until a Prism opens it', async () => {
    await render(<ColorPicker runner={fakeRunner()} />);
    expect(screen.queryByTestId('color-picker')).toBeNull();
  });

  it('offers four buttons that speak their color, and plays the one you pick', async () => {
    const runner = fakeRunner();
    await act(async () => matchStore.setState({ overlay: 'colorPicker' }));
    await render(<ColorPicker runner={runner} />);
    for (const c of COLORS) {
      const button = screen.getByTestId(`color-${c}`);
      expect(button.props.accessibilityRole).toBe('button');
      expect(button.props.accessibilityLabel).toBe(names.color[c]);
    }
    await fireEvent.press(screen.getByRole('button', { name: names.color.c }));
    expect(runner.chooseColor).toHaveBeenCalledWith('c', expect.any(Number));
    expect(runner.cancelColor).not.toHaveBeenCalled();
  });

  it('cancels on a tap outside the buttons', async () => {
    const runner = fakeRunner();
    await act(async () => matchStore.setState({ overlay: 'colorPicker' }));
    await render(<ColorPicker runner={runner} />);
    await fireEvent.press(screen.getByTestId('color-picker-backdrop'));
    expect(runner.cancelColor).toHaveBeenCalledTimes(1);
    expect(runner.chooseColor).not.toHaveBeenCalled();
  });
});

function summary(over: Partial<ResultSummary> = {}): ResultSummary {
  return {
    // Shared places: two seats tie for 2nd, so the last seat is 4th (1, 2, 2, 4).
    rows: [
      { seat: 0, name: 'You', place: 2, cardsLeft: 3 },
      { seat: 1, name: 'Volt', place: 4, cardsLeft: 9 },
      { seat: 2, name: 'Nova', place: 1, cardsLeft: 0 },
      { seat: 3, name: 'Pixel', place: 2, cardsLeft: 3 },
    ],
    you: { cardsPlayed: 14, stacksPassed: 2, blitzMisses: 1 },
    longestChain: null,
    timeouts: null,
    blasts: null,
    powersFired: null,
    slams: null,
    matchTimeMs: 65_400,
    turnCount: 37,
    reason: 'out',
    youWon: false,
    award: null,
    bonusClaimed: false,
    ...over,
  };
}

async function openResult(result: ResultSummary) {
  await act(async () => matchStore.setState({ status: 'over', overlay: 'result', result }));
}

describe('ResultPanel', () => {
  it('stays hidden until the result overlay opens', async () => {
    await act(async () => matchStore.setState({ result: summary() }));
    await render(<ResultPanel onRematch={jest.fn()} onHome={jest.fn()} />);
    expect(screen.queryByTestId('result-panel')).toBeNull();
  });

  it('reads place by place with shared places, then your stats, time and turns', async () => {
    await openResult(summary());
    await render(<ResultPanel onRematch={jest.fn()} onHome={jest.fn()} />);
    expect(screen.getByTestId('result-panel')).toBeTruthy();

    const rows = screen.getAllByTestId(/^result-row-/).map((n) => n.props.accessibilityLabel);
    expect(rows).toEqual([
      '1st, Nova, 0 cards left',
      '2nd, You, 3 cards left',
      '2nd, Pixel, 3 cards left',
      '4th, Volt, 9 cards left',
    ]);
    for (const stat of [
      'Cards played: 14',
      'Penalties passed: 2',
      'BLITZ! misses: 1',
      'Time: 1:05',
      'Turns: 37',
    ]) {
      expect(screen.getByLabelText(stat)).toBeTruthy();
    }
    expect(screen.getByRole('header', { name: 'Nova wins' })).toBeTruthy();
  });

  it('sends Rematch and Home to their handlers', async () => {
    const onRematch = jest.fn();
    const onHome = jest.fn();
    await openResult(summary({ youWon: true }));
    await render(<ResultPanel onRematch={onRematch} onHome={onHome} />);
    await fireEvent.press(screen.getByTestId('rematch-button'));
    await fireEvent.press(screen.getByTestId('home-button'));
    expect(onRematch).toHaveBeenCalledTimes(1);
    expect(onHome).toHaveBeenCalledTimes(1);
  });
});

describe('ErrorPanel', () => {
  it('stays hidden until the match freezes on a glitch', async () => {
    await render(<ErrorPanel onNewMatch={jest.fn()} onHome={jest.fn()} />);
    expect(screen.queryByTestId('error-panel')).toBeNull();
  });

  it('offers a new match or home once the error overlay opens', async () => {
    const onNewMatch = jest.fn();
    const onHome = jest.fn();
    await act(async () => matchStore.setState({ status: 'error', overlay: 'error' }));
    await render(<ErrorPanel onNewMatch={onNewMatch} onHome={onHome} />);

    expect(screen.getByTestId('error-panel')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'New match' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Home' }));
    expect(onNewMatch).toHaveBeenCalledTimes(1);
    expect(onHome).toHaveBeenCalledTimes(1);
  });

  it('does not report again, because the runner already sent the match report', async () => {
    const capture = Sentry.captureException as jest.Mock;
    capture.mockClear();
    await act(async () => matchStore.setState({ status: 'error', overlay: 'error' }));
    await render(<ErrorPanel onNewMatch={jest.fn()} onHome={jest.fn()} />);
    expect(capture).not.toHaveBeenCalled();
  });
});

describe('MatchCrashScreen', () => {
  const capture = Sentry.captureException as jest.Mock;

  beforeEach(() => {
    capture.mockClear();
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('reports the render crash once, tagged as a match render error', async () => {
    const error = new Error('render blew up');
    const { rerender } = await render(
      <MatchCrashScreen error={error} onNewMatch={jest.fn()} onHome={jest.fn()} />,
    );
    await rerender(<MatchCrashScreen error={error} onNewMatch={jest.fn()} onHome={jest.fn()} />);

    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith(error, { tags: { area: 'match', where: 'render' } });
  });

  it('shows the glitch panel with working New match and Home buttons', async () => {
    const onNewMatch = jest.fn();
    const onHome = jest.fn();
    await render(
      <MatchCrashScreen error={new Error('x')} onNewMatch={onNewMatch} onHome={onHome} />,
    );

    expect(screen.getByTestId('match-crash')).toBeTruthy();
    expect(screen.getByTestId('error-panel')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('new-match-button'));
    await fireEvent.press(screen.getByTestId('error-home-button'));
    expect(onNewMatch).toHaveBeenCalledTimes(1);
    expect(onHome).toHaveBeenCalledTimes(1);
  });
});

describe('result text', () => {
  it('heads a win, a loss and a capped match', () => {
    expect(resultHeading(summary({ youWon: true }))).toBe('You win!');
    expect(resultHeading(summary())).toBe('Nova wins');
    expect(resultHeading(summary({ reason: 'matchCap' }))).toBe("Time's up");
    expect(resultHeading(summary({ reason: 'turnCap', youWon: true }))).toBe("Time's up");
  });

  it('formats active time as m:ss and places as ordinals', () => {
    expect(formatMatchTime(0)).toBe('0:00');
    expect(formatMatchTime(59_999)).toBe('0:59');
    expect(formatMatchTime(605_000)).toBe('10:05');
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 103].map(ordinal)).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
      '22nd',
      '103rd',
    ]);
  });
});

describe('PauseOverlay table line (spec 0005, AC-2; spec 0007, AC-5)', () => {
  const runner = {
    resume: jest.fn(),
    restart: jest.fn(),
    setPeek: jest.fn(),
  } as unknown as MatchRunner;
  const meta = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      name: i === 0 ? 'You' : `Bot ${i}`,
      tag: i ? 'Aggro' : null,
    }));

  it('leads with the mode, then the difficulty and the player count', async () => {
    await act(async () =>
      matchStore.setState({
        overlay: 'pause',
        mode: 'blitz',
        difficulty: 'hard',
        seatMeta: meta(4),
      }),
    );
    await render(<PauseOverlay runner={runner} onQuit={jest.fn()} />);
    expect(screen.getByTestId('pause-table-line').props.children).toBe('Blitz · Hard · 4 players');
  });

  it('formats every level in both modes', () => {
    expect(tableLine('classic', 'easy', 2)).toBe('Classic · Easy · 2 players');
    expect(tableLine('classic', 'normal', 2)).toBe('Classic · Normal · 2 players');
    expect(tableLine('blitz', 'normal', 4)).toBe('Blitz · Normal · 4 players');
    expect(tableLine('blitz', 'hard', 3)).toBe('Blitz · Hard · 3 players');
  });
});
