// Spec 0007, AC-6 to AC-8: the hand's slide. Press a playable card and move sideways to start a
// chain, pass over cards to collect what the chain map allows, back up to drop the last, lift to
// play in collected order, or drop below the front row to cancel. Classic has no slide.
import { act, render, screen } from '@testing-library/react-native';
import { useEffect, type ReactElement } from 'react';
import { GestureHandlerRootView, State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import * as Worklets from 'react-native-worklets';

import {
  builtTwists,
  CARD_COUNT,
  cardOf,
  createMatch,
  legalPlays,
  resolveRules,
  view,
  type CardId,
  type Color,
  type Face,
  type PlayerView,
} from '@/engine';
import { buildChainMap } from '@/match/chainMap';
import type { MatchRunner } from '@/match/runner';
import { initialMatchState, matchStore } from '@/stores/matchStore';
import { hand as handTokens, useScale } from '@/ui/theme';

import { chainStates, slideStep } from '../chainSlide';
import { Hand } from '../Hand';
import { cardAt, chainCancelY, handFrontY, handSlots, sortHand } from '../layout';
import { createTimeline } from '../timeline';

const ALL: CardId[] = Array.from({ length: CARD_COUNT }, (_, i) => i);
function card(color: Color, face: Face, nth = 0): CardId {
  const id = ALL.filter((i) => cardOf(i).color === color && cardOf(i).face === face)[nth];
  if (id === undefined) throw new Error('no such card');
  return id;
}

const A5 = card('a', 5);
const A6 = card('a', 6);
const A7 = card('a', 7);
const B9 = card('b', 9);
const TOP = card('a', 4);

function yourTurn(hand: CardId[], chains = true): PlayerView {
  const twists = chains ? builtTwists() : {};
  const rules = resolveRules('classic', { seats: 4, twists });
  const v = view(createMatch({ seed: 9, rules }).state, 0);
  return {
    ...v,
    current: 0,
    hand,
    topCard: TOP,
    activeColor: 'a',
    penalty: null,
    drawnCard: null,
    turn: { stage: 'choose', deadline: null },
  };
}

async function publish(v: PlayerView) {
  await act(async () => {
    matchStore.setState({
      status: 'playing',
      mode: v.rules.twists.chains ? 'blitz' : 'classic',
      view: v,
      hints: legalPlays(v),
      chainMap: v.rules.twists.chains ? buildChainMap(v) : null,
    });
  });
}

function fakeRunner() {
  return {
    tapCard: jest.fn(),
    playChain: jest.fn(),
    onShake: () => () => {},
  } as unknown as MatchRunner & { tapCard: jest.Mock; playChain: jest.Mock };
}

/** The design scale the hand renders at, read once the tree mounts. */
const probe = { scale: 1 };
function ScaleProbe() {
  const s = useScale();
  useEffect(() => {
    probe.scale = s;
  }, [s]);
  return null;
}

function inRoot(ui: ReactElement): ReactElement {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ScaleProbe />
      {ui}
    </GestureHandlerRootView>
  );
}

/** Touch points (in points, not design units) over each card of `hand`, by card id. */
function pointsFor(hand: CardId[]): Map<CardId, { x: number; y: number }> {
  const order = sortHand(hand);
  const slots = handSlots(order.length);
  return new Map(
    order.map((id, i) => [
      id,
      { x: (slots[i]?.x ?? 0) * probe.scale, y: (slots[i]?.y ?? 0) * probe.scale },
    ]),
  );
}

/** A slide: press on the first point, cross `slideStart` sideways, visit the rest, lift. */
function slide(path: { x: number; y: number }[], end: State = State.END) {
  const [first, ...rest] = path;
  if (!first) throw new Error('empty path');
  fireGestureHandler(getByGestureTestId('hand-slide'), [
    { state: State.BEGAN, x: first.x, y: first.y },
    { state: State.ACTIVE, x: first.x + (handTokens.slideStart + 1) * probe.scale, y: first.y },
    ...rest.map((p) => ({ state: State.ACTIVE, x: p.x, y: p.y })),
    { state: end },
  ]);
}

function setup(hand: CardId[], chains = true) {
  const runner = fakeRunner();
  const timeline = createTimeline({ now: () => 0, setTimer: () => 0, clearTimer: () => {} });
  return { runner, timeline, hand, chains };
}

beforeEach(() => {
  matchStore.setState(initialMatchState, true);
});

describe('slide to chain (AC-6, AC-7)', () => {
  const hand = [A5, A6, A7, B9];

  async function mount(chains = true) {
    const s = setup(hand, chains);
    await render(inRoot(<Hand runner={s.runner} timeline={s.timeline} />));
    await publish(yourTurn(hand, chains));
    return { runner: s.runner, at: pointsFor(hand) };
  }

  it('plays a run in the order the thumb passed the cards', async () => {
    const { runner, at } = await mount();
    await act(async () => slide([at.get(A5)!, at.get(A6)!, at.get(A7)!]));
    expect(runner.playChain).toHaveBeenCalledTimes(1);
    expect(runner.playChain.mock.calls[0]?.[0]).toEqual([A5, A6, A7]);
    expect(runner.tapCard).not.toHaveBeenCalled();
  });

  it('ignores cards that do not extend the chain', async () => {
    const { runner, at } = await mount();
    await act(async () => slide([at.get(A5)!, at.get(B9)!, at.get(A6)!]));
    expect(runner.playChain.mock.calls[0]?.[0]).toEqual([A5, A6]);
  });

  it('moving back onto the second to last card drops the last', async () => {
    const { runner, at } = await mount();
    await act(async () => slide([at.get(A5)!, at.get(A6)!, at.get(A7)!, at.get(A6)!]));
    expect(runner.playChain.mock.calls[0]?.[0]).toEqual([A5, A6]);
  });

  it('a slide that never leaves the first card lifts as one card', async () => {
    const { runner, at } = await mount();
    await act(async () => slide([at.get(A5)!]));
    expect(runner.playChain.mock.calls[0]?.[0]).toEqual([A5]);
  });

  it('cancels below the front row and sends nothing', async () => {
    const { runner, at } = await mount();
    const a7 = at.get(A7)!;
    const below = { x: a7.x, y: (chainCancelY(hand.length) + 1) * probe.scale };
    await act(async () => slide([at.get(A5)!, at.get(A6)!, below, a7]));
    expect(runner.playChain).not.toHaveBeenCalled();
  });

  it('never starts on a card that is not playable', async () => {
    const { runner, at } = await mount();
    await act(async () => slide([at.get(B9)!, at.get(A5)!]));
    expect(runner.playChain).not.toHaveBeenCalled();
  });

  it('sends nothing when the gesture is cancelled', async () => {
    const { runner, at } = await mount();
    await act(async () => slide([at.get(A5)!, at.get(A6)!], State.CANCELLED));
    expect(runner.playChain).not.toHaveBeenCalled();
  });

  it('is off while the match is paused, and works again on resume (AC-7)', async () => {
    const { runner, at } = await mount();
    await act(async () => matchStore.setState({ status: 'paused' }));
    await act(async () => slide([at.get(A5)!, at.get(A6)!]));
    expect(runner.playChain).not.toHaveBeenCalled();

    await act(async () => matchStore.setState({ status: 'playing' }));
    await act(async () => slide([at.get(A5)!, at.get(A6)!]));
    expect(runner.playChain.mock.calls[0]?.[0]).toEqual([A5, A6]);
  });

  it('is off in Classic', async () => {
    const { runner, at } = await mount(false);
    await act(async () => slide([at.get(A5)!, at.get(A6)!]));
    expect(runner.playChain).not.toHaveBeenCalled();
  });
});

describe('a late update from the UI thread (AC-7)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('drops a chain update queued before your hand changed', async () => {
    // Worklets capture `scheduleOnRN` when the hand renders, so spy before the first render.
    // Calls pass through until `hold` is on, then wait, as if the JS thread were busy.
    const pass = Worklets.scheduleOnRN;
    const queued: { fn: (...a: unknown[]) => void; args: unknown[] }[] = [];
    let hold = false;
    jest.spyOn(Worklets, 'scheduleOnRN').mockImplementation(((
      fn: (...a: unknown[]) => void,
      ...args: unknown[]
    ) => {
      if (hold) queued.push({ fn, args });
      else pass(fn, ...args);
    }) as typeof Worklets.scheduleOnRN);

    const hand = [A5, A6, A7, B9];
    const s = setup(hand);
    await render(inRoot(<Hand runner={s.runner} timeline={s.timeline} />));
    await publish(yourTurn(hand));
    const at = pointsFor(hand);

    hold = true;
    await act(async () => slide([at.get(A5)!, at.get(A6)!]));
    hold = false;
    // The first two calls with ids grew the chain: [A5], then [A5, A6]. The lift comes after.
    const growing = queued
      .filter((q) => Array.isArray(q.args[0]) && (q.args[0] as unknown[]).length > 0)
      .slice(0, 2);
    expect(growing.map((q) => q.args[0])).toEqual([[A5], [A5, A6]]);
    expect(growing[0]!.fn).toBe(growing[1]!.fn);

    // Your hand changes before those calls reach JS, then they arrive late.
    const newHand = [A5, A6, A7, B9, card('c', 2)];
    await publish(yourTurn(newHand));
    await act(async () => {
      for (const q of growing) q.fn(...q.args);
    });

    const actions = (id: CardId) =>
      (
        (screen.getByTestId(`card-${id}`).props.accessibilityActions ?? []) as { name: string }[]
      ).map((a) => a.name);
    expect(actions(A5)).toEqual(['startChain']);
  });
});

describe('where chains are not allowed (AC-8)', () => {
  it('is off while your turn settles, in the drawn decision and off turn', async () => {
    const hand = [A5, A6, A7, B9];
    const s = setup(hand);
    await render(inRoot(<Hand runner={s.runner} timeline={s.timeline} />));
    const at = pointsFor(hand);
    const stages: PlayerView[] = [
      { ...yourTurn(hand), turn: { stage: 'awaitingSettle', deadline: null } },
      { ...yourTurn(hand), turn: { stage: 'drawnDecision', deadline: null }, drawnCard: A5 },
      { ...yourTurn(hand), current: 2 },
    ];
    for (const v of stages) {
      await act(async () => {
        // The runner only publishes a map on your `choose` turn.
        matchStore.setState({
          status: 'playing',
          mode: 'blitz',
          view: v,
          hints: legalPlays(v),
          chainMap: null,
        });
      });
      await act(async () => slide([at.get(A5)!, at.get(A6)!]));
    }
    expect(s.runner.playChain).not.toHaveBeenCalled();
  });
});

describe('slide helpers', () => {
  const v = yourTurn([A5, A6, A7, B9]);
  const map = buildChainMap(v);
  const playable = legalPlays(v).playable;

  it('slideStep collects, ignores and drops back', () => {
    expect(slideStep(map, [A5], A6, playable)).toEqual([A5, A6]);
    expect(slideStep(map, [A5, A6], B9, playable)).toEqual([A5, A6]);
    expect(slideStep(map, [A5, A6], A5, playable)).toEqual([A5]);
    const same = [A5, A6];
    expect(slideStep(map, same, A6, playable)).toBe(same);
    expect(slideStep(map, same, null, playable)).toBe(same);
  });

  it('chainStates marks collected, extenders and the rest', () => {
    const states = chainStates(map, [A5, A6], playable);
    expect(states.get(A5)).toBe('selected');
    expect(states.get(A6)).toBe('selected');
    expect(states.get(A7)).toBe('playable');
    expect(states.get(B9)).toBeUndefined();
  });

  it('cardAt picks the card drawn on top where cards overlap', () => {
    const order = sortHand(Array.from({ length: 20 }, (_, i) => i));
    const slots = handSlots(order.length);
    // Every slot center hits its own card or one drawn above it, never one below.
    slots.forEach((p, i) => {
      const hit = cardAt(p.x, p.y, order, slots);
      expect(order.indexOf(hit as CardId)).toBeGreaterThanOrEqual(i);
    });
    // The last card is always on top at its own center.
    const last = slots.at(-1)!;
    expect(cardAt(last.x, last.y, order, slots)).toBe(order.at(-1));
    expect(cardAt(-500, -500, order, slots)).toBeNull();
  });

  it('the cancel line sits cancelDrop below the front row, so the front row never cancels', () => {
    for (const count of [1, 7, 13, 20, 30]) {
      expect(chainCancelY(count)).toBe(handFrontY(count) + handTokens.cancelDrop);
      const maxRowY = Math.max(...handSlots(count).map((p) => p.y));
      expect(maxRowY).toBeLessThan(chainCancelY(count));
    }
  });
});
