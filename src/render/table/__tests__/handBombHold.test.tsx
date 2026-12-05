// Spec 0011 AC-7: a blast on you mid drag. While a slide is active the hand keeps its layout and
// the new cards are not laid out; on the finger lifting they join and the hand reflows. A card
// leaving the hand ends the hold at once. The drag's end is held back through a `scheduleOnRN`
// spy (set before the first render), so the test can publish while the finger is still down.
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

import { Hand } from '../Hand';
import { handSlots, sortHand } from '../layout';
import { createTimeline } from '../timeline';

const ALL: CardId[] = Array.from({ length: CARD_COUNT }, (_, i) => i);
function card(color: Color, face: Face, nth = 0): CardId {
  const id = ALL.filter((i) => cardOf(i).color === color && cardOf(i).face === face)[nth];
  if (id === undefined) throw new Error('no such card');
  return id;
}

const A5 = card('a', 5);
const A6 = card('a', 6);
const B9 = card('b', 9);
const TOP = card('a', 4);
// The blast's 4 cards.
const DRAWN = [card('c', 1), card('c', 2), card('d', 3), card('d', 8)];

function yourTurn(hand: CardId[]): PlayerView {
  const rules = resolveRules('classic', { seats: 4, twists: builtTwists() });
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
      mode: 'blitz',
      view: v,
      hints: legalPlays(v),
      chainMap: buildChainMap(v),
    });
  });
}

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

const shown = () => screen.queryAllByTestId(/^card-\d+$/).length;

describe('the drag hold (spec 0011 AC-7)', () => {
  let releases: (() => void)[] = [];

  beforeEach(() => {
    matchStore.setState(initialMatchState, true);
    releases = [];
    const real = Worklets.scheduleOnRN;
    jest.spyOn(Worklets, 'scheduleOnRN').mockImplementation(((
      fn: (...args: unknown[]) => void,
      ...args: unknown[]
    ) => {
      // Hold the drag's end back: the finger stays down until the test releases it.
      if (fn.name === 'onDragEnd') {
        releases.push(() => fn(...args));
        return;
      }
      return (real as (f: typeof fn, ...a: unknown[]) => void)(fn, ...args);
    }) as typeof Worklets.scheduleOnRN);
  });
  afterEach(() => jest.restoreAllMocks());

  async function mountAndPress(hand: CardId[]) {
    const runner = {
      tapCard: jest.fn(),
      playChain: jest.fn(),
      onShake: () => () => {},
    } as unknown as MatchRunner;
    const timeline = createTimeline({ now: () => 0, setTimer: () => 0, clearTimer: () => {} });
    await render(inRoot(<Hand runner={runner} timeline={timeline} />));
    await publish(yourTurn(hand));
    // A slide from a card that cannot start a chain: it takes the hold and plays nothing.
    const order = sortHand(hand);
    const slots = handSlots(order.length);
    const i = order.indexOf(B9);
    const x = (slots[i]?.x ?? 0) * probe.scale;
    const y = (slots[i]?.y ?? 0) * probe.scale;
    await act(async () =>
      fireGestureHandler(getByGestureTestId('hand-slide'), [
        { state: State.BEGAN, x, y },
        { state: State.ACTIVE, x: x + (handTokens.slideStart + 1) * probe.scale, y },
        { state: State.END },
      ]),
    );
    expect(releases).toHaveLength(1);
    return runner;
  }

  it('lays out the blast cards only after the finger lifts', async () => {
    const hand = [A5, A6, B9];
    await mountAndPress(hand);
    expect(shown()).toBe(3);

    await publish(yourTurn([...hand, ...DRAWN]));
    expect(shown()).toBe(3);
    for (const id of DRAWN) expect(screen.queryByTestId(`card-${id}`)).toBeNull();

    await act(async () => releases.shift()?.());
    expect(shown()).toBe(7);
    for (const id of DRAWN) expect(screen.getByTestId(`card-${id}`)).toBeTruthy();
  });

  it('a card leaving the hand ends the hold at once', async () => {
    const hand = [A5, A6, B9];
    await mountAndPress(hand);
    await publish(yourTurn([A6, B9, ...DRAWN]));
    expect(screen.queryByTestId(`card-${A5}`)).toBeNull();
    expect(shown()).toBe(6);
  });
});
