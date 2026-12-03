// Spec 0007, AC-15 and AC-16: in Blitz on your `choose` turn, chain starters show the linked hint
// edge, and screen reader users build the same chain with accessibility actions (Start chain,
// Add to chain, Play chain, Cancel chain), announced as it grows. Classic offers neither.
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { AccessibilityInfo } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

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

import { chainAnnouncement, Hand } from '../Hand';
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
const C2 = card('c', 2);
const HAND = [A5, A6, A7, B9, C2];

function yourTurn(chains: boolean, stage: 'choose' | 'drawnDecision' = 'choose'): PlayerView {
  const rules = resolveRules('classic', { seats: 4, twists: chains ? builtTwists() : {} });
  const v = view(createMatch({ seed: 9, rules }).state, 0);
  return {
    ...v,
    current: 0,
    hand: HAND,
    topCard: card('a', 4),
    activeColor: 'a',
    penalty: null,
    drawnCard: stage === 'drawnDecision' ? A5 : null,
    turn: { stage, deadline: null },
  };
}

async function publish(v: PlayerView) {
  const mapOn = v.rules.twists.chains && v.turn.stage === 'choose';
  await act(async () => {
    matchStore.setState({
      status: 'playing',
      mode: v.rules.twists.chains ? 'blitz' : 'classic',
      view: v,
      hints: legalPlays(v),
      chainMap: mapOn ? buildChainMap(v) : null,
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

function inRoot(ui: ReactElement): ReactElement {
  return <GestureHandlerRootView style={{ flex: 1 }}>{ui}</GestureHandlerRootView>;
}

async function mount(v: PlayerView) {
  const runner = fakeRunner();
  const timeline = createTimeline({ now: () => 0, setTimer: () => 0, clearTimer: () => {} });
  await render(inRoot(<Hand runner={runner} timeline={timeline} />));
  await publish(v);
  return runner;
}

function actionsOf(id: CardId): string[] {
  const actions = screen.getByTestId(`card-${id}`).props.accessibilityActions as
    { name: string }[] | undefined;
  return (actions ?? []).map((a) => a.name);
}

async function act11y(id: CardId, actionName: string) {
  await fireEvent(screen.getByTestId(`card-${id}`), 'accessibilityAction', {
    nativeEvent: { actionName },
  });
}

const hinted = () =>
  screen
    .queryAllByTestId(/-chain-hint$/)
    .map((n) => (n.props.testID as string).replace('-chain-hint', ''));

beforeEach(() => {
  matchStore.setState(initialMatchState, true);
  // RN's jest setup makes the announce APIs jest.fn mocks, so a spy would carry earlier calls.
  jest.clearAllMocks();
});
afterEach(() => jest.restoreAllMocks());

describe('chain hint (AC-15)', () => {
  it('edges exactly the starters on your Blitz choose turn', async () => {
    await mount(yourTurn(true));
    const starters = buildChainMap(yourTurn(true)).starters;
    expect(starters.length).toBeGreaterThan(0);
    expect(hinted().sort()).toEqual(starters.map((id) => `card-${id}`).sort());
  });

  it('never shows in Classic, in drawnDecision or off turn', async () => {
    await mount(yourTurn(false));
    expect(hinted()).toEqual([]);
    await publish(yourTurn(true, 'drawnDecision'));
    expect(hinted()).toEqual([]);
    await publish({ ...yourTurn(true), current: 1 });
    expect(hinted()).toEqual([]);
  });

  it('goes away while a chain is being built', async () => {
    await mount(yourTurn(true));
    await act11y(A5, 'startChain');
    expect(hinted()).toEqual([]);
  });
});

describe('chains without sliding (AC-16)', () => {
  it('offers Start chain only on starters, and nothing on other cards', async () => {
    await mount(yourTurn(true));
    expect(actionsOf(A5)).toEqual(['startChain']);
    expect(actionsOf(C2)).toEqual([]);
  });

  it('builds, announces and plays a chain, sending the same call as a lift', async () => {
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);
    const runner = await mount(yourTurn(true));

    await act11y(A5, 'startChain');
    expect(actionsOf(A5)).toEqual(['playChain', 'cancelChain']);
    expect(actionsOf(A6)).toEqual(['addToChain']);
    expect(actionsOf(C2)).toEqual([]);

    await act11y(A6, 'addToChain');
    await act11y(A7, 'addToChain');
    expect(announce.mock.calls.map((c) => c[0])).toEqual([
      chainAnnouncement(1),
      chainAnnouncement(2),
      'Chain, 3 cards',
    ]);
    expect(screen.getByTestId(`card-${A7}`).props.accessibilityState.selected).toBe(true);

    await act11y(A6, 'playChain');
    expect(runner.playChain).toHaveBeenCalledTimes(1);
    expect(runner.playChain.mock.calls[0]?.[0]).toEqual([A5, A6, A7]);
    expect(actionsOf(A5)).toEqual(['startChain']);
  });

  it('cancels without sending a move', async () => {
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    const runner = await mount(yourTurn(true));
    await act11y(A5, 'startChain');
    await act11y(A5, 'cancelChain');
    expect(runner.playChain).not.toHaveBeenCalled();
    // Back to no chain: starters offer Start chain again (A6 starts A6 A7 too).
    expect(actionsOf(A5)).toEqual(['startChain']);
    expect(actionsOf(A6)).toEqual(['startChain']);
  });

  it('clears the chain when your hand changes, like a slide', async () => {
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    await mount(yourTurn(true));
    await act11y(A5, 'startChain');
    await publish({ ...yourTurn(true), hand: [A5, A6, A7, B9] });
    expect(actionsOf(A5)).toEqual(['startChain']);
  });

  // AC-7: the chain in progress (slide or accessibility) belongs to the hand, stage and pause
  // state it was collected in, so any change to them cancels it.
  it('clears the chain when you pause, and it does not come back on resume', async () => {
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    const runner = await mount(yourTurn(true));
    await act11y(A5, 'startChain');
    expect(actionsOf(A5)).toEqual(['playChain', 'cancelChain']);

    await act(async () => matchStore.setState({ status: 'paused' }));
    await act(async () => matchStore.setState({ status: 'playing' }));

    expect(actionsOf(A5)).toEqual(['startChain']);
    expect(runner.playChain).not.toHaveBeenCalled();
  });

  it('clears the chain when the stage leaves choose', async () => {
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    const runner = await mount(yourTurn(true));
    await act11y(A5, 'startChain');

    await publish(yourTurn(true, 'drawnDecision'));
    expect(actionsOf(A5)).toEqual([]);
    await publish(yourTurn(true));

    expect(actionsOf(A5)).toEqual(['startChain']);
    expect(runner.playChain).not.toHaveBeenCalled();
  });

  it('keeps the chain through a republish with the same hand and stage', async () => {
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    await mount(yourTurn(true));
    await act11y(A5, 'startChain');
    await act11y(A6, 'addToChain');

    await publish(yourTurn(true));

    expect(actionsOf(A5)).toEqual(['playChain', 'cancelChain']);
    expect(actionsOf(A7)).toEqual(['addToChain']);
  });

  it('offers no chain actions in Classic', async () => {
    await mount(yourTurn(false));
    for (const id of HAND) expect(actionsOf(id)).toEqual([]);
  });
});
