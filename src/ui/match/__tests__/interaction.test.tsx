// Spec 0004, AC-4 and AC-7: the BLITZ! button's lit, armed and late states, its countdown ring,
// and the "Your turn" banner with its screen reader announcement. Driven through the real store.
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { createMatch, legalPlays, resolveRules, view, type PlayerView } from '@/engine';
import type { MatchRunner } from '@/match/runner';
import { initialMatchState, matchStore } from '@/stores/matchStore';
import { names } from '@/ui/theme';

import { BlitzButton } from '../BlitzButton';
import { TurnBanner } from '../TurnBanner';

function baseView(): PlayerView {
  const { state } = createMatch({ seed: 5, rules: resolveRules('classic', { seats: 4 }) });
  return view(state, 0);
}

/** Your turn in `choose` with two cards, the first one matching the top card's color. */
function yourTwoCardTurn(): PlayerView {
  const v = baseView();
  const top = v.topCard;
  return {
    ...v,
    current: 0,
    turn: { stage: 'choose', deadline: null },
    // A Prism is always playable without a penalty, so one card is always legal.
    hand: [96, top === 0 ? 1 : 0],
  };
}

async function publish(v: PlayerView, extra: Partial<typeof initialMatchState> = {}) {
  await act(async () => {
    matchStore.setState({ status: 'playing', view: v, hints: legalPlays(v), ...extra });
  });
}

function fakeRunner(): MatchRunner & { tapBlitz: jest.Mock } {
  return { tapBlitz: jest.fn() } as unknown as MatchRunner & { tapBlitz: jest.Mock };
}

// Fake timers keep the BLITZ! pulse (an endless repeat) from running on into the next test.
beforeEach(() => {
  jest.useFakeTimers();
  matchStore.setState(initialMatchState, true);
});
afterEach(() => jest.useRealTimers());

describe('BlitzButton', () => {
  it('stays disabled when no call is possible', async () => {
    await publish({ ...baseView(), current: 1 });
    await render(<BlitzButton runner={fakeRunner()} />);
    expect(screen.getByTestId('blitz-button')).toBeDisabled();
  });

  it('lights on your turn with 2 cards and one playable, and sends taps to the runner', async () => {
    const runner = fakeRunner();
    await publish(yourTwoCardTurn());
    await render(<BlitzButton runner={runner} />);
    const button = screen.getByTestId('blitz-button');
    expect(button).toBeEnabled();
    expect(button.props.accessibilityState).toMatchObject({ selected: false });
    await fireEvent.press(button);
    expect(runner.tapBlitz).toHaveBeenCalledTimes(1);
  });

  it('reports selected while armed', async () => {
    await publish(yourTwoCardTurn(), { blitzArmed: true });
    await render(<BlitzButton runner={fakeRunner()} />);
    const button = screen.getByRole('button', { name: 'BLITZ!, armed' });
    expect(button.props.accessibilityState).toMatchObject({ selected: true });
  });

  it('wakes for a late call and shows the ring only once the deadline is set', async () => {
    const v = baseView();
    const late: PlayerView = {
      ...v,
      current: 1,
      hand: [v.hand[0] ?? 0],
      calledBlitz: false,
      blitzDeadlines: [{ seat: 0, deadline: null }],
    };
    await publish(late);
    await render(<BlitzButton runner={fakeRunner()} />);
    const button = screen.getByRole('button', { name: 'BLITZ!, call it now' });
    expect(button).toBeEnabled();
    expect(screen.queryByTestId('blitz-countdown')).toBeNull();

    // The ring needs the button's size, which arrives with layout.
    await fireEvent(screen.getByTestId('blitz-slot'), 'layout', {
      nativeEvent: { layout: { width: 140, height: 68, x: 0, y: 0 } },
    });
    await publish({ ...late, blitzDeadlines: [{ seat: 0, deadline: late.now + 2000 }] });
    expect(screen.getByTestId('blitz-countdown')).toBeTruthy();
  });
});

// The band is hidden from screen readers on purpose: they hear the announcement instead.
const HIDDEN = { includeHiddenElements: true } as const;

describe('TurnBanner', () => {
  it('shows and announces "Your turn" once per turn', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await render(<TurnBanner />);
    expect(screen.queryByTestId('turn-banner', HIDDEN)).toBeNull();

    await publish(yourTwoCardTurn(), { banner: { kind: 'yourTurn', key: 3 } });
    expect(screen.getByTestId('turn-banner', HIDDEN)).toBeTruthy();
    expect(screen.getByText(names.banner.yourTurn, HIDDEN)).toBeTruthy();
    expect(announce).toHaveBeenCalledTimes(1);

    // Another publish in the same turn does not replay it; the next turn does.
    await publish(yourTwoCardTurn(), { banner: { kind: 'yourTurn', key: 3 } });
    expect(announce).toHaveBeenCalledTimes(1);
    await publish(yourTwoCardTurn(), { banner: { kind: 'yourTurn', key: 7 } });
    expect(announce).toHaveBeenCalledTimes(2);
    expect(announce).toHaveBeenLastCalledWith(names.banner.yourTurn);
  });
});
