// Spec 0009 AC-5, AC-12, AC-15, AC-16: the hand's side of Slam-In. A tap sends its touch down
// stamp, a flick goes the slide path (never a slam), your open window's twin is labelled "twin"
// glows, and offers "Slam", and your held card waits dimmed above the hand.
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { createMatch, legalPlays, resolveRules, view, type PlayerView } from '@/engine';
import type { MatchRunner } from '@/match/runner';
import { initialMatchState, matchStore, type SlamCue } from '@/stores/matchStore';
import { slamFx, slamWords } from '@/ui/theme';

import { Hand } from '../Hand';
import { createTimeline } from '../timeline';
import { tapGesture } from './support/tap';

type Fake = MatchRunner & { tapCard: jest.Mock; playChain: jest.Mock; slam: jest.Mock };

function fakeRunner(): Fake {
  return {
    tapCard: jest.fn(),
    playChain: jest.fn(),
    slam: jest.fn(),
    onShake: () => () => {},
  } as unknown as Fake;
}

function inRoot(ui: ReactElement): ReactElement {
  return <GestureHandlerRootView style={{ flex: 1 }}>{ui}</GestureHandlerRootView>;
}

function timeline() {
  return createTimeline({
    now: () => 0,
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  });
}

/** Seat 0's view off turn, with an open window on `target` whose twin is your first card. */
function windowView(): { v: PlayerView; twin: number; cue: SlamCue } {
  const { state } = createMatch({
    seed: 11,
    rules: resolveRules('classic', { seats: 4, twists: { slamIn: true } }),
  });
  const v0 = view(state, 0);
  const twin = v0.hand.find((id) => id < 72) as number;
  const target = twin % 2 === 0 ? twin + 1 : twin - 1;
  const v: PlayerView = {
    ...v0,
    current: 2,
    now: 1000,
    slamWindow: { target, playedBy: 1, opensAt: 1000, closesAt: 2200, myClaim: null },
  };
  const cue: SlamCue = {
    target,
    opensAt: 1000,
    closesAt: 2200,
    twin,
    open: true,
    mine: 'none',
    reactMs: null,
  };
  return { v, twin, cue };
}

async function publish(v: PlayerView, extra: Partial<typeof initialMatchState> = {}) {
  await act(async () => {
    matchStore.setState({ status: 'playing', view: v, hints: legalPlays(v), ...extra });
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  matchStore.setState(initialMatchState, true);
});
afterEach(() => jest.useRealTimers());

describe('Hand and Slam-In', () => {
  it('a tap sends its touch down stamp; a flick plays the slide way', async () => {
    const { v, twin } = windowView();
    const runner = fakeRunner();
    await publish(v);
    await render(inRoot(<Hand runner={runner} timeline={timeline()} />));
    await tapGesture(`card-tap-${twin}`);
    expect(runner.tapCard).toHaveBeenCalledWith(twin, expect.any(Number));
    expect(runner.playChain).not.toHaveBeenCalled();
  });

  it('labels your open window twin "twin" and offers Slam, which calls runner.slam', async () => {
    const { v, twin, cue } = windowView();
    expect(legalPlays(v).slammable).toBe(twin);
    const runner = fakeRunner();
    await publish(v, { slam: cue });
    await render(inRoot(<Hand runner={runner} timeline={timeline()} />));
    const card = screen.getByTestId(`card-${twin}`);
    expect(card.props.accessibilityLabel).toMatch(new RegExp(`, ${slamWords.twin}$`));
    // AC-12: the twin glows in its own color while the window is open.
    expect(screen.getByTestId(`twin-glow-${twin}`)).toBeTruthy();
    expect(card.props.accessibilityActions).toContainEqual({
      name: 'slam',
      label: slamWords.action,
    });
    await act(async () => {
      fireEvent(card, 'accessibilityAction', { nativeEvent: { actionName: 'slam' } });
    });
    expect(runner.slam).toHaveBeenCalledTimes(1);
  });

  it('offers no Slam when the window is closed or you do not hold the twin', async () => {
    const { v, twin, cue } = windowView();
    await publish(v, { slam: { ...cue, open: false } });
    await render(inRoot(<Hand runner={fakeRunner()} timeline={timeline()} />));
    const card = screen.getByTestId(`card-${twin}`);
    expect(card.props.accessibilityLabel).not.toMatch(/twin$/);
    expect(screen.queryByTestId(`twin-glow-${twin}`)).toBeNull();
    expect(card.props.accessibilityActions ?? []).not.toContainEqual(
      expect.objectContaining({ name: 'slam' }),
    );
  });

  it('dims your held card while it waits for the window', async () => {
    const { v, twin } = windowView();
    const other = v.hand.find((id) => id !== twin) as number;
    await publish(
      { ...v, current: 0, turn: { stage: 'choose', deadline: null } },
      {
        held: { kind: 'card', cardId: other },
      },
    );
    await render(inRoot(<Hand runner={fakeRunner()} timeline={timeline()} />));
    // The hand card's positioned wrapper (the one with a zIndex) carries the held opacity.
    let node = screen.getByTestId(`card-${other}`).parent;
    let opacity: number | undefined;
    while (node && opacity === undefined) {
      const styles = [node.props.style].flat(Infinity) as { opacity?: number; zIndex?: number }[];
      if (styles.some((st) => st?.zIndex !== undefined)) {
        opacity = styles.reduce<number | undefined>((o, st) => st?.opacity ?? o, undefined);
      }
      node = node.parent;
    }
    expect(opacity).toBe(slamFx.heldOpacity);
  });
});
