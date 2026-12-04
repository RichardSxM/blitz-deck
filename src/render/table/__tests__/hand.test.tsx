// Spec 0004, AC-3, AC-4 and AC-18: the hand's card states come from the runner's hints (only
// legal cards on your open turn are `playable`), the hand dims off turn but not while your own
// turn settles, and each opponent chip reads its name, card count and turn.
import { act, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { createMatch, legalPlays, resolveRules, view, type PlayerView } from '@/engine';
import type { MatchRunner } from '@/match/runner';
import { initialMatchState, matchStore } from '@/stores/matchStore';
import { hand as handTokens } from '@/ui/theme';

import { Hand } from '../Hand';
import { sortHand } from '../layout';
import { Opponents } from '../Opponents';
import { createTimeline, type Timeline } from '../timeline';
import { tapGesture } from './support/tap';

function baseView(): PlayerView {
  const { state } = createMatch({ seed: 11, rules: resolveRules('classic', { seats: 4 }) });
  return view(state, 0);
}

async function publish(v: PlayerView) {
  await act(async () => {
    matchStore.setState({
      status: 'playing',
      view: v,
      hints: legalPlays(v),
      seatMeta: [
        { name: 'You', tag: null },
        { name: 'Volt', tag: 'Aggro' },
        { name: 'Nova', tag: 'Careful' },
        { name: 'Pixel', tag: 'Chaos' },
      ],
    });
  });
}

function fakeRunner(): MatchRunner & { tapCard: jest.Mock } {
  return {
    tapCard: jest.fn(),
    onShake: () => () => {},
  } as unknown as MatchRunner & { tapCard: jest.Mock };
}

function makeTimeline(): Timeline {
  return createTimeline({
    now: () => 0,
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  });
}

function inRoot(ui: ReactElement): ReactElement {
  return <GestureHandlerRootView style={{ flex: 1 }}>{ui}</GestureHandlerRootView>;
}

/** A card reads as a button only in the `playable` (or `selected`) state, else as an image. */
function isPlayable(cardId: number): boolean {
  return screen.getByTestId(`card-${cardId}`).props.accessibilityRole === 'button';
}

function handOpacity(): number {
  const style = [screen.getByTestId('hand').props.style].flat(Infinity) as { opacity?: number }[];
  return style.reduce<number>((o, s) => s?.opacity ?? o, 1);
}

beforeEach(() => {
  jest.useFakeTimers();
  matchStore.setState(initialMatchState, true);
});
afterEach(() => jest.useRealTimers());

describe('Hand', () => {
  it('raises exactly the hinted cards on your open turn, at full opacity', async () => {
    // A Prism (96) is always legal without a penalty, so at least one card is playable.
    const v: PlayerView = {
      ...baseView(),
      current: 0,
      turn: { stage: 'choose', deadline: null },
    };
    const yours = { ...v, hand: [...v.hand, 96] };
    await publish(yours);
    await render(inRoot(<Hand runner={fakeRunner()} timeline={makeTimeline()} />));

    const playable = new Set(legalPlays(yours).playable);
    expect(playable.size).toBeGreaterThan(0);
    for (const id of yours.hand) expect(isPlayable(id)).toBe(playable.has(id));
    expect(handOpacity()).toBe(1);
  });

  it('shows every card at rest and dims the hand off turn', async () => {
    const v = { ...baseView(), current: 2 };
    await publish(v);
    await render(inRoot(<Hand runner={fakeRunner()} timeline={makeTimeline()} />));
    for (const id of v.hand) expect(isPlayable(id)).toBe(false);
    expect(handOpacity()).toBe(handTokens.idleOpacity);
  });

  it('keeps cards at rest without dimming while your own turn settles', async () => {
    const v: PlayerView = {
      ...baseView(),
      current: 0,
      turn: { stage: 'awaitingSettle', deadline: null },
    };
    await publish(v);
    await render(inRoot(<Hand runner={fakeRunner()} timeline={makeTimeline()} />));
    for (const id of v.hand) expect(isPlayable(id)).toBe(false);
    expect(handOpacity()).toBe(1);
  });

  it('lays the cards out in sorted order and sends each tap to the runner', async () => {
    const v = { ...baseView(), current: 0 };
    const runner = fakeRunner();
    await publish(v);
    await render(inRoot(<Hand runner={runner} timeline={makeTimeline()} />));
    const rendered = screen
      .getAllByTestId(/^card-\d+$/)
      .map((n) => Number(n.props.testID.slice(5)));
    expect(rendered).toEqual(sortHand(v.hand));

    const first = rendered[0] ?? 0;
    await tapGesture(`card-tap-${first}`);
    expect(runner.tapCard).toHaveBeenCalledWith(first, expect.any(Number));
  });
});

describe('Opponents', () => {
  it('reads each chip as name, style tag, card count and turn', async () => {
    const v = baseView();
    await publish({
      ...v,
      current: 2,
      seats: v.seats.map((s, i) => (i === 3 ? { ...s, handCount: 1 } : s)),
    });
    await render(<Opponents runner={fakeRunner()} timeline={makeTimeline()} />);
    const label = (seat: number) =>
      screen.getByTestId(`opponent-chip-${seat}`).props.accessibilityLabel as string;
    const count = v.seats[1]?.handCount ?? 0;
    expect(label(1)).toBe(`Volt, Aggro, ${count} cards`);
    expect(label(2)).toBe(`Nova, Careful, ${v.seats[2]?.handCount ?? 0} cards, their turn`);
    expect(label(3)).toBe('Pixel, Chaos, 1 card');
  });
});
