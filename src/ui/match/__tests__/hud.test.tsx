// Spec 0004, AC-8, AC-13, AC-18 (build task 5): callouts come from the `names` tokens and start
// when their event animates; the ring, arrows and penalty badge read the store and speak; a win
// shows "YOU WIN" and a loss dims the table with the winner's chip glowing.
import { act, render, screen } from '@testing-library/react-native';

import { createMatch, legalPlays, resolveRules, view, type PlayerView } from '@/engine';
import type { FilteredEvent } from '@/match/events';
import { initialMatchState, matchStore, type ResultSummary } from '@/stores/matchStore';
import { chipLabel } from '@/ui/PlayerChip';
import { names } from '@/ui/theme';

import { calloutPoint, calloutsFor } from '../Callouts';
import { directionLabel, HudOverlay, HudUnderlay, penaltyLabel, ringLabel } from '../Hud';
import { MatchEnd } from '../MatchEnd';

jest.mock('@/render/effects/WinBurst', () => ({ WinBurst: () => null }));

const BANNED = /\b(Skip|Reverse|Wild|Draw Two)\b/;

function baseView(): PlayerView {
  const { state } = createMatch({ seed: 5, rules: resolveRules('classic', { seats: 4 }) });
  return view(state, 0);
}

async function publish(partial: Partial<typeof initialMatchState>) {
  await act(async () => {
    matchStore.setState({ ...initialMatchState, ...partial }, true);
  });
}

beforeEach(() => matchStore.setState(initialMatchState, true));

describe('calloutsFor', () => {
  const events: FilteredEvent[] = [
    { type: 'cardsPlayed', at: 0, seat: 1, cards: [10] },
    { type: 'turnSkipped', at: 0, seat: 2 },
    { type: 'directionReversed', at: 0, direction: -1 },
    { type: 'penaltyStacked', at: 0, seat: 1, amount: 4, target: 2 },
    { type: 'colorChosen', at: 0, seat: 1, color: 'a' },
    { type: 'blitzCalled', at: 0, seat: 1 },
    { type: 'blitzMissed', at: 0, seat: 0, penalty: 2 },
    { type: 'pileReshuffled', at: 0, count: 30 },
  ];
  const durations = [360, 300, 300, 200, 200, 400, 0, 500];

  it('maps each action event to its token text, in order', () => {
    const texts = calloutsFor({ events, durations }).map((c) => c.text);
    expect(texts).toEqual([
      names.callout.block,
      names.callout.flip,
      '+4',
      'Magenta!',
      'BLITZ!',
      'Missed BLITZ!',
      names.callout.reshuffle,
    ]);
    expect(texts.filter((t) => BANNED.test(t))).toEqual([]);
  });

  it('starts each callout when its event starts animating', () => {
    const delays = calloutsFor({ events, durations }).map((c) => c.delayMs);
    expect(delays).toEqual([360, 660, 960, 1160, 1360, 1760, 1760]);
  });

  it('raises BLITZ! calls from the caller and the rest from the center', () => {
    const [block, , , , blitz, missed] = calloutsFor({ events, durations });
    expect(block?.seat).toBeNull();
    expect(blitz?.seat).toBe(1);
    expect(missed?.seat).toBe(0);
  });

  it('keeps every callout point inside the table', () => {
    for (const seats of [2, 3, 4]) {
      for (let seat = 0; seat < seats; seat++) {
        const { x } = calloutPoint(seat, seats);
        expect(x).toBeGreaterThanOrEqual(80);
        expect(x).toBeLessThanOrEqual(310);
      }
    }
  });
});

describe('HUD', () => {
  it('speaks the ring, the arrows and the penalty badge from the store', async () => {
    const v: PlayerView = { ...baseView(), activeColor: 'b', direction: -1, current: 2 };
    v.penalty = { amount: 4 };
    await render(
      <>
        <HudUnderlay />
        <HudOverlay />
      </>,
    );
    await publish({
      status: 'playing',
      view: v,
      hints: legalPlays(v),
      seatNames: ['You', 'Volt', 'Nova', 'Pixel'],
    });

    expect(screen.getByTestId('color-ring').props.accessibilityLabel).toBe(ringLabel('b'));
    expect(ringLabel('b')).toBe('Color to match: Cyan, circle');
    expect(screen.getByTestId('color-ring-b')).toBeTruthy();
    expect(screen.getByTestId('direction-arrows').props.accessibilityLabel).toBe(
      directionLabel(-1),
    );
    expect(screen.getByTestId('penalty-badge').props.accessibilityLabel).toBe(
      'plus 4 aimed at Nova',
    );
    expect(penaltyLabel(2, 'You')).toBe('plus 2 aimed at You');
  });

  it('hides the badge with no stack pending', async () => {
    await render(<HudOverlay />);
    const v = { ...baseView(), penalty: null };
    await publish({ status: 'playing', view: v, hints: legalPlays(v), seatNames: ['You', 'A'] });
    expect(screen.queryByTestId('penalty-badge')).toBeNull();
  });
});

describe('MatchEnd', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  function result(youWon: boolean): ResultSummary {
    return {
      rows: [
        { seat: 0, name: 'You', place: youWon ? 1 : 2, cardsLeft: youWon ? 0 : 3 },
        { seat: 1, name: 'Volt', place: youWon ? 2 : 1, cardsLeft: youWon ? 4 : 0 },
      ],
      you: { cardsPlayed: 9, stacksPassed: 1, blitzMisses: 0 },
      matchTimeMs: 61_000,
      turnCount: 30,
      reason: 'out',
      youWon,
    };
  }

  it('shows YOU WIN once the last card lands, and clears when the result opens', async () => {
    await render(<MatchEnd />);
    await publish({ status: 'over', result: result(true) });
    expect(screen.queryByTestId('you-win', { includeHiddenElements: true })).toBeNull();
    await act(async () => {
      jest.advanceTimersByTime(400);
    });
    expect(screen.getByTestId('you-win', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByTestId('loss-dim')).toBeNull();

    await act(async () => {
      matchStore.setState({ overlay: 'result' });
    });
    expect(screen.queryByTestId('you-win', { includeHiddenElements: true })).toBeNull();
  });

  it('dims the table on a loss', async () => {
    await render(<MatchEnd />);
    await publish({ status: 'over', result: result(false) });
    await act(async () => {
      jest.advanceTimersByTime(400);
    });
    expect(screen.getByTestId('loss-dim')).toBeTruthy();
    expect(screen.queryByTestId('you-win', { includeHiddenElements: true })).toBeNull();
  });

  it('names the winner on their chip', () => {
    expect(chipLabel('Volt', 0, false, { winner: true })).toBe('Volt, 0 cards, winner');
  });
});
