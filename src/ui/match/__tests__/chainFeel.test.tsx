// Spec 0007, AC-11, AC-13, AC-14, AC-17 (build task 4): the BLITZ! rule with chains, rival meter
// pips, the three escalating chain tiers (callouts, meter beat, sparks, edge flash) and the
// "Longest chain" result line.
import { act, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import * as Reanimated from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';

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
import { blitzLit } from '@/match/blitzRule';
import { CHAIN_STAGGER_MS, cardsPlayedMs } from '@/match/budget';
import { buildChainMap } from '@/match/chainMap';
import type { EventBatch, FilteredEvent } from '@/match/events';
import type { MatchRunner } from '@/match/runner';
import { initialMatchState, matchStore, type ResultSummary } from '@/stores/matchStore';
import { TABLE } from '@/render/table/layout';
import { chipLabel, PlayerChip } from '@/ui/PlayerChip';
import { chain, names } from '@/ui/theme';

import { calloutOrigin, calloutsFor, Callouts, comboBoxWidth } from '../Callouts';
import { ChainFeedback } from '../ChainFeedback';
import {
  chainHitsFor,
  chainParticles,
  chainTier,
  comboScale,
  comboText,
  lastCardLeadMs,
  meterGlow,
} from '../chainFx';
import { ResultPanel } from '../ResultPanel';

const bursts: number[] = [];
jest.mock('@/render/effects/WinBurst', () => ({
  BURST_LIFE_S: 1.4,
  BURST_MAX: 140,
  ParticleBurst: ({ count }: { count: number }) => {
    bursts.push(count);
    return null;
  },
}));

const ALL: CardId[] = Array.from({ length: CARD_COUNT }, (_, i) => i);
function card(color: Color, face: Face, nth = 0): CardId {
  const id = ALL.filter((i) => cardOf(i).color === color && cardOf(i).face === face)[nth];
  if (id === undefined) throw new Error('no such card');
  return id;
}

function played(seat: number, n: number): FilteredEvent {
  return { type: 'cardsPlayed', at: 0, seat, cards: Array.from({ length: n }, (_, i) => i) };
}

beforeEach(() => {
  matchStore.setState(initialMatchState, true);
  meterGlow.reset();
  bursts.length = 0;
});

// ---------------------------------------------------------------------------

describe('chain tiers (AC-14)', () => {
  it('maps 2, 3 and 4 or more cards to the three tiers, and singles to none', () => {
    expect([1, 2, 3, 4, 7].map(chainTier)).toEqual([null, 0, 1, 2, 2]);
  });

  it('says COMBO for 2 and 3 cards and BLITZ CHAIN from 4, from the names tokens', () => {
    expect(comboText(2)).toBe(names.combo.replace('{n}', '2'));
    expect(comboText(3)).toBe('COMBO x3');
    expect(comboText(5)).toBe('BLITZ CHAIN x5');
  });

  it('scales callouts 1.0, 1.25, 1.5, and an opponent at 0.6 of that', () => {
    expect([0, 1, 2].map((t) => comboScale(t as 0 | 1 | 2, 0))).toEqual([1, 1.25, 1.5]);
    expect(comboScale(2, 3)).toBeCloseTo(1.5 * 0.6);
  });

  it('throws no particles at 2 cards, a spark at 3 and the full burst at 4, 0.6 of it for a rival', () => {
    expect(chainParticles(0, 0, 140)).toBe(0);
    expect(chainParticles(1, 0, 140)).toBe(Math.floor(140 * chain.particleShare[1]));
    expect(chainParticles(2, 0, 140)).toBe(140);
    expect(chainParticles(2, 1, 140)).toBe(Math.floor(140 * 0.6));
    // Reduce Motion: the budget is 0, so nothing.
    expect(chainParticles(2, 0, 0)).toBe(0);
  });

  it('keeps the chain stagger token equal to the runner budget value', () => {
    expect(chain.stagger).toBe(CHAIN_STAGGER_MS);
  });

  it('lands each chain as its last card leaves, scaled with compression', () => {
    expect(lastCardLeadMs(3, cardsPlayedMs(3))).toBe(180);
    // A batch compressed to half keeps the lead inside the flight.
    expect(lastCardLeadMs(3, cardsPlayedMs(3) / 2)).toBe(90);
    const hits = chainHitsFor({
      events: [played(1, 1), played(2, 4)],
      durations: [360, cardsPlayedMs(4)],
    });
    expect(hits).toEqual([{ seat: 2, cards: 4, tier: 2, delayMs: 360 + 270 }]);
  });
});

describe('chain callouts (AC-14)', () => {
  it('adds one combo callout per chain, in event order, at its tier scale', () => {
    const list = calloutsFor({
      events: [played(0, 2), { type: 'turnSkipped', at: 0, seat: 1 }, played(1, 4)],
      durations: [cardsPlayedMs(2), 300, cardsPlayedMs(4)],
    });
    expect(list.map((c) => [c.kind, c.text, c.seat, c.scale])).toEqual([
      ['combo', 'COMBO x2', 0, 1],
      ['block', names.callout.block, null, 1],
      ['combo', 'BLITZ CHAIN x4', 1, 1.5 * 0.6],
    ]);
    expect(list.map((c) => c.delayMs)).toEqual([
      90,
      cardsPlayedMs(2),
      cardsPlayedMs(2) + 300 + 270,
    ]);
  });

  it('raises yours from the discard and keeps the scaled text on the table', () => {
    for (const scale of chain.calloutScale) {
      const at = calloutOrigin({ kind: 'combo', seat: 0, scale }, 4);
      const half = (comboBoxWidth(scale) * scale) / 2;
      expect(at.x - half).toBeGreaterThanOrEqual(0);
      expect(at.x + half).toBeLessThanOrEqual(TABLE.width);
    }
  });

  describe('Callouts', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => {
      jest.useRealTimers();
      jest.restoreAllMocks();
    });

    it('shows the combo and announces it politely, naming a rival', async () => {
      const polite = jest
        .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
        .mockImplementation(() => undefined);
      await act(async () =>
        matchStore.setState({
          seatMeta: [
            { name: 'You', tag: null },
            { name: 'Volt', tag: 'Aggro' },
          ],
        }),
      );
      const { runner, emit } = subscribingRunner();
      await render(<Callouts runner={runner} />);
      await emit([played(1, 3)], [cardsPlayedMs(3)]);
      await advance(179);
      expect(screen.queryByTestId('callout-combo')).toBeNull();
      await advance(1);
      expect(screen.getByText('COMBO x3')).toBeTruthy();
      expect(polite).toHaveBeenCalledWith('Volt, COMBO x3', { queue: true, priority: 'low' });
    });
  });
});

describe('ChainFeedback (AC-14)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  /** A stand in shared value that records every write (the Reanimated mock has no `set`). */
  function recordingValue() {
    const writes: unknown[] = [];
    const value = { set: (v: unknown) => writes.push(v), get: () => 0 };
    return { flash: value as unknown as SharedValue<number>, writes };
  }

  async function mount() {
    const { flash, writes } = recordingValue();
    const { runner, emit } = subscribingRunner();
    await render(<ChainFeedback runner={runner} edgeFlash={flash} />);
    return { writes, emit };
  }

  it('beats the playing seat meter for every tier, and only once the last card leaves', async () => {
    const { emit } = await mount();
    await emit([played(2, 2)], [cardsPlayedMs(2)]);
    expect(meterGlow.get()[2]).toBeUndefined();
    await advance(90);
    expect(meterGlow.get()[2]).toBe(1);
    expect(bursts).toEqual([]);
  });

  it('sparks at 3 cards and bursts at 4, a rival at 0.6 of yours', async () => {
    const { emit } = await mount();
    await emit([played(0, 3), played(1, 4)], [cardsPlayedMs(3), cardsPlayedMs(4)]);
    // Step the clock so each spark renders before its life ends.
    await advance(180);
    await advance(cardsPlayedMs(3) - 180 + 270);
    expect(new Set(bursts).size).toBe(2);
    expect([...new Set(bursts)]).toEqual([Math.floor(140 * 0.35), Math.floor(140 * 0.6)]);
  });

  it('starts the edge flash only for 4 or more cards', async () => {
    const { writes, emit } = await mount();
    await emit([played(0, 3)], [cardsPlayedMs(3)]);
    // The first batch of a match resets the flash to 0, and a 3 card chain adds nothing.
    await advance(400);
    expect(writes).toEqual([0]);
    await emit([played(0, 4)], [cardsPlayedMs(4)]);
    await advance(269);
    expect(writes).toHaveLength(1);
    await advance(1);
    expect(writes).toHaveLength(2);
  });

  it('under Reduce Motion keeps the meter beat but throws no particles and no flash, even at 4 cards', async () => {
    jest.spyOn(Reanimated, 'useReducedMotion').mockReturnValue(true);
    try {
      const { writes, emit } = await mount();
      await emit([played(0, 3), played(1, 4)], [cardsPlayedMs(3), cardsPlayedMs(4)]);
      await advance(cardsPlayedMs(3) + cardsPlayedMs(4));

      expect(meterGlow.get()[0]).toBe(1);
      expect(meterGlow.get()[1]).toBe(1);
      expect(bursts).toEqual([]);
      // Only the first batch's reset to 0, never a flash.
      expect(writes).toEqual([0]);
    } finally {
      jest.restoreAllMocks();
    }
  });
});

// ---------------------------------------------------------------------------

describe('BLITZ! with chains (AC-11)', () => {
  const A5 = card('a', 5);
  const A6 = card('a', 6);
  const B9 = card('b', 9);
  const C2 = card('c', 2);

  function turn(hand: CardId[], blitz: boolean, stage: 'choose' | 'drawnDecision' = 'choose') {
    const rules = resolveRules('classic', { seats: 2, twists: blitz ? builtTwists() : {} });
    const base = view(createMatch({ seed: 3, rules }).state, 0);
    const v: PlayerView = {
      ...base,
      current: 0,
      hand,
      topCard: card('a', 4),
      activeColor: 'a',
      penalty: null,
      drawnCard: stage === 'drawnDecision' ? (hand[0] ?? null) : null,
      turn: { stage, deadline: null },
    };
    const map = blitz && stage === 'choose' ? buildChainMap(v) : null;
    return blitzLit(v, legalPlays(v).playable.length, map);
  }

  it('lights in Blitz with 3 cards when a 2 card run leaves 1', () => {
    expect(turn([A5, A6, B9], true)).toBe(true);
  });

  it('stays dark with 3 cards and only singles', () => {
    expect(turn([A5, B9, C2], true)).toBe(false);
  });

  it('keeps the 2 card rule in Classic, and stays dark there at 3 cards', () => {
    expect(turn([A5, B9], false)).toBe(true);
    expect(turn([A5, A6, B9], false)).toBe(false);
  });

  it('keeps the 2 card rule in drawnDecision, where the drawn card plays alone', () => {
    expect(turn([A5, B9], true, 'drawnDecision')).toBe(true);
  });
});

describe('rival pips (AC-13)', () => {
  it('adds the meter to the chip label before the turn', () => {
    expect(chipLabel('Volt', 5, true, { tag: 'Aggro', meter: { value: 3, max: 5 } })).toBe(
      'Volt, Aggro, 5 cards, meter 3 of 5, their turn',
    );
  });

  it('draws meterMax pips lit to the value', async () => {
    await render(
      <PlayerChip name="Nova" cardCount={4} active={false} meter={2} meterMax={5} testID="chip" />,
    );
    expect(screen.getAllByTestId('chip-pips-lit')).toHaveLength(2);
    expect(screen.getAllByTestId('chip-pips-off')).toHaveLength(3);
  });

  it('has no pips without a meter (Classic)', async () => {
    await render(<PlayerChip name="Nova" cardCount={4} active={false} testID="chip" />);
    expect(screen.queryByTestId('chip-pips')).toBeNull();
    expect(screen.getByLabelText('Nova, 4 cards')).toBeTruthy();
  });
});

describe('Longest chain result line (AC-17)', () => {
  function summary(longestChain: number | null): ResultSummary {
    return {
      rows: [{ seat: 0, name: 'You', place: 1, cardsLeft: 0 }],
      you: { cardsPlayed: 12, stacksPassed: 0, blitzMisses: 0 },
      longestChain,
      powersFired: null,
      slams: null,
      timeouts: null,
      blasts: null,
      matchTimeMs: 60_000,
      turnCount: 20,
      reason: 'out',
      youWon: true,
      award: null,
      bonusClaimed: false,
    };
  }

  it('shows the value as is in Blitz', async () => {
    await act(async () => matchStore.setState({ overlay: 'result', result: summary(4) }));
    await render(<ResultPanel onRematch={jest.fn()} onHome={jest.fn()} />);
    expect(screen.getByLabelText('Longest chain: 4')).toBeTruthy();
  });

  it('has no line in Classic', async () => {
    await act(async () => matchStore.setState({ overlay: 'result', result: summary(null) }));
    await render(<ResultPanel onRematch={jest.fn()} onHome={jest.fn()} />);
    expect(screen.queryByTestId('result-longest-chain')).toBeNull();
  });
});

// ---------------------------------------------------------------------------

type Listener = (batch: EventBatch) => void;

function subscribingRunner() {
  const listeners = new Set<Listener>();
  const runner = {
    subscribe: (fn: Listener) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  } as unknown as MatchRunner;
  let id = 0;
  const base = view(
    createMatch({ seed: 5, rules: resolveRules('classic', { seats: 4 }) }).state,
    0,
  );
  const emit = async (events: FilteredEvent[], durations: number[], generation = 0) => {
    await act(async () => {
      for (const fn of listeners) {
        fn({ id: ++id, generation, startAt: 0, events, durations, view: base, immediate: false });
      }
    });
  };
  return { runner, emit };
}

async function advance(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
}
