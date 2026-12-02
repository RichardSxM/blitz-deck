// Spec 0004, AC-5, AC-13 and AC-18: the Prism color picker's four spoken buttons and its cancel,
// and the result panel's place by place rows (shared places), your stats, time and heading.
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { COLORS } from '@/engine';
import type { MatchRunner } from '@/match/runner';
import { initialMatchState, matchStore, type ResultSummary } from '@/stores/matchStore';
import { names } from '@/ui/theme';

import { ColorPicker } from '../ColorPicker';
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
    matchTimeMs: 65_400,
    turnCount: 37,
    reason: 'out',
    youWon: false,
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
