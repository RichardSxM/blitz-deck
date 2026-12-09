// Spec 0008 AC-14, AC-15, AC-16, AC-18: the feel of a fire. The cut in banner and its fire line,
// the landing effects at their offsets, the ice and the ring overlays, the rival info card on a
// long press, and the "Powers fired" result line. Motion and the 400 ms hold are checked on
// device.
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { createMatch, resolveRules, view } from '@/engine';
import type { EventBatch, FilteredEvent } from '@/match/events';
import type { MatchRunner } from '@/match/runner';
import { PowerFx, powerMoments } from '@/render/effects/PowerFx';
import { initialMatchState, matchStore, type ResultSummary } from '@/stores/matchStore';
import { PlayerChip } from '@/ui/PlayerChip';
import { HexRing, IceCrust } from '@/ui/PowerStatus';
import { powerFx, powerWords } from '@/ui/theme';

import { bannerText, fireLine, PowerBanner } from '../PowerBanner';
import { ResultPanel } from '../ResultPanel';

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
  const emit = async (events: FilteredEvent[], durations: number[]) => {
    await act(async () => {
      for (const fn of listeners) {
        fn({
          id: ++id,
          generation: 0,
          startAt: 0,
          events,
          durations,
          view: base,
          immediate: false,
        });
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

const meter = (seat: number): FilteredEvent => ({ type: 'meterChanged', at: 0, seat, meter: 0 });
const fired = (
  seat: number,
  characterId: 'frostbyte' | 'ember' | 'glitch' | 'aegis',
  extra: { target?: number; cards?: number[] } = {},
): FilteredEvent =>
  ({
    type: 'powerFired',
    at: 0,
    seat,
    characterId,
    powerId: { frostbyte: 'freeze', ember: 'wildfire', glitch: 'steal', aegis: 'shield' }[
      characterId
    ],
    ...extra,
  }) as FilteredEvent;

const NAMES = ['You', 'Volt', 'Nova', 'Pixel'];

beforeEach(() => {
  jest.useFakeTimers();
  matchStore.setState(initialMatchState, true);
  matchStore.setState({ seatMeta: NAMES.map((name) => ({ name, tag: null })) });
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('moments and words (AC-14)', () => {
  it('finds each fire and bounce at its offset in the batch', () => {
    const bounce: FilteredEvent = { type: 'penaltyBounced', at: 0, from: 2, to: 3, amount: 4 };
    const list = powerMoments({
      events: [meter(1), fired(1, 'frostbyte', { target: 0 }), bounce],
      durations: [120, 1000, 600],
    });
    expect(list.map((m) => [m.kind, m.delayMs])).toEqual([
      ['fired', 120],
      ['bounce', 1120],
    ]);
  });

  it('names the firer and the target in the fire line, and caps the banner', () => {
    const m = (seat: number, characterId: 'frostbyte' | 'ember', target: number | null) => ({
      kind: 'fired' as const,
      delayMs: 0,
      seat,
      characterId,
      powerId: characterId === 'ember' ? ('wildfire' as const) : ('freeze' as const),
      target,
      cards: [],
    });
    expect(fireLine(m(1, 'frostbyte', 0), NAMES)).toBe('Volt fired Freeze at you');
    expect(fireLine(m(0, 'frostbyte', 2), NAMES)).toBe('You fired Freeze at Nova');
    expect(fireLine(m(3, 'ember', null), NAMES)).toBe('Pixel fired Wildfire');
    expect(bannerText({ characterId: 'frostbyte' })).toBe('FREEZE!');
  });
});

describe('cut in banner (AC-14)', () => {
  it('sweeps in at the fire, announces it politely, and is gone after the cut in', async () => {
    const polite = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockImplementation(() => undefined);
    const { runner, emit } = subscribingRunner();
    await render(<PowerBanner runner={runner} />);

    await emit([meter(1), fired(1, 'frostbyte', { target: 0 })], [100, 1000]);
    expect(screen.queryByTestId('power-banner', { includeHiddenElements: true })).toBeNull();
    await advance(100);
    expect(
      screen.getByTestId('power-banner-text', { includeHiddenElements: true }),
    ).toHaveTextContent('FREEZE!');
    expect(polite).toHaveBeenCalledWith('Volt fired Freeze at you', {
      queue: true,
      priority: 'low',
    });
    await advance(powerFx.cutInMs);
    expect(screen.queryByTestId('power-banner', { includeHiddenElements: true })).toBeNull();
  });
});

describe('landing effects (AC-14)', () => {
  const fx = (kind: string) =>
    screen.queryByTestId(`power-fx-${kind}`, { includeHiddenElements: true });

  it('streams Steal cells after the cut in, for the effect time', async () => {
    const { runner, emit } = subscribingRunner();
    await render(<PowerFx runner={runner} />);
    await emit([fired(2, 'glitch', { target: 1 })], [1000]);
    await advance(powerFx.cutInMs - 1);
    expect(fx('fired')).toBeNull();
    await advance(1);
    expect(fx('fired')).toBeTruthy();
    await advance(powerFx.effectMs);
    expect(fx('fired')).toBeNull();
  });

  it('flies the burned cards for Wildfire', async () => {
    const { runner, emit } = subscribingRunner();
    await render(<PowerFx runner={runner} />);
    await emit([fired(0, 'ember', { cards: [3, 7] })], [1000]);
    await advance(powerFx.cutInMs);
    expect(screen.getByTestId('burn-3', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('burn-7', { includeHiddenElements: true })).toBeTruthy();
  });

  it('draws nothing here for Freeze and Shield (their overlays land them)', async () => {
    const { runner, emit } = subscribingRunner();
    await render(<PowerFx runner={runner} />);
    await emit([fired(1, 'frostbyte', { target: 2 }), fired(3, 'aegis')], [1000, 1000]);
    await advance(3000);
    expect(fx('fired')).toBeNull();
  });

  it('slides the bounced stack at once, for the bounce time', async () => {
    const { runner, emit } = subscribingRunner();
    await render(<PowerFx runner={runner} />);
    await emit([{ type: 'penaltyBounced', at: 0, from: 2, to: 3, amount: 4 }], [600]);
    await advance(0);
    expect(fx('bounce')).toBeTruthy();
    await advance(powerFx.bounceMs);
    expect(fx('bounce')).toBeNull();
  });
});

describe('status overlays (AC-15)', () => {
  const hidden = { includeHiddenElements: true };

  it('shows the ice while frozen, and keeps it for the shatter after', async () => {
    const r = await render(<IceCrust active testID="ice" />);
    expect(screen.getByTestId('ice', hidden)).toBeTruthy();
    await r.rerender(<IceCrust active={false} testID="ice" />);
    expect(screen.getByTestId('ice', hidden)).toBeTruthy();
    await advance(powerFx.shatterMs);
    expect(screen.queryByTestId('ice', hidden)).toBeNull();
  });

  it('raises the ring when shielded, and flashes it out over the bounce time', async () => {
    const r = await render(<HexRing active={false} testID="ring" />);
    expect(screen.queryByTestId('ring', hidden)).toBeNull();
    await r.rerender(<HexRing active testID="ring" />);
    expect(screen.getByTestId('ring', hidden)).toBeTruthy();
    await r.rerender(<HexRing active={false} testID="ring" />);
    await advance(powerFx.bounceMs - 1);
    expect(screen.getByTestId('ring', hidden)).toBeTruthy();
    await advance(1);
    expect(screen.queryByTestId('ring', hidden)).toBeNull();
  });

  it('draws them on a rival chip and names them, but leaves your chip to your hand and meter', async () => {
    const r = await render(
      <PlayerChip name="Volt" cardCount={5} active={false} frozen shielded testID="chip" />,
    );
    expect(screen.getByTestId('chip-frozen', hidden)).toBeTruthy();
    expect(screen.getByTestId('chip-shielded', hidden)).toBeTruthy();
    expect(screen.getByTestId('chip').props.accessibilityLabel).toBe(
      'Volt, 5 cards, frozen, shielded',
    );
    await r.rerender(
      <PlayerChip
        name="You"
        cardCount={5}
        active={false}
        frozen
        shielded
        statusOnChip={false}
        testID="chip"
      />,
    );
    expect(screen.queryByTestId('chip-frozen', hidden)).toBeNull();
    expect(screen.getByTestId('chip').props.accessibilityLabel).toBe(
      'You, 5 cards, frozen, shielded',
    );
  });
});

describe('rival info card (AC-16)', () => {
  const chip = (characterId: 'frostbyte' | null) => (
    <PlayerChip
      name="Volt"
      tag="Aggro"
      cardCount={5}
      active={false}
      characterId={characterId}
      testID="opponent-chip-1"
      infoTestID="rival-info-1"
    />
  );
  const info = () => screen.queryByTestId('rival-info-1', { includeHiddenElements: true });

  it('opens on a long press with the name, power and one liner, and closes on release', async () => {
    await render(chip('frostbyte'));
    const target = screen.getByTestId('opponent-chip-1');
    expect(target.props.accessibilityLabel).toBe('Volt, Aggro, Frostbyte, Freeze, 5 cards');
    await fireEvent(target, 'longPress');
    expect(info()).toHaveTextContent(/Volt/);
    expect(info()).toHaveTextContent(/Frostbyte, Freeze/);
    expect(info()).toHaveTextContent(/Skip a rival's next turn/);
    await fireEvent(target, 'pressOut');
    expect(info()).toBeNull();
  });

  it('closes by itself after 3 s', async () => {
    await render(chip('frostbyte'));
    await fireEvent(screen.getByTestId('opponent-chip-1'), 'longPress');
    await advance(powerFx.infoMs - 1);
    expect(info()).toBeTruthy();
    await advance(1);
    expect(info()).toBeNull();
  });

  it('is not there in Classic (no character)', async () => {
    await render(chip(null));
    await fireEvent(screen.getByTestId('opponent-chip-1'), 'longPress');
    expect(info()).toBeNull();
    expect(screen.getByTestId('opponent-chip-1').props.accessibilityLabel).toBe(
      'Volt, Aggro, 5 cards',
    );
  });
});

describe('result line (AC-18)', () => {
  const summary = (powersFired: number | null): ResultSummary => ({
    rows: [{ seat: 0, name: 'You', place: 1, cardsLeft: 0 }],
    you: { cardsPlayed: 12, stacksPassed: 0, blitzMisses: 0 },
    longestChain: powersFired === null ? null : 3,
    powersFired,
    slams: powersFired === null ? null : 0,
    timeouts: powersFired === null ? null : 0,
    blasts: powersFired === null ? null : 0,
    matchTimeMs: 60_000,
    turnCount: 20,
    reason: 'out',
    youWon: true,
    award: null,
    bonusClaimed: false,
  });

  it('shows Powers fired in Blitz', async () => {
    await act(async () => matchStore.setState({ overlay: 'result', result: summary(2) }));
    await render(<ResultPanel onRematch={jest.fn()} onHome={jest.fn()} />);
    expect(screen.getByLabelText(`${powerWords.powersFired}: 2`)).toBeTruthy();
  });

  it('has no line in Classic', async () => {
    await act(async () => matchStore.setState({ overlay: 'result', result: summary(null) }));
    await render(<ResultPanel onRematch={jest.fn()} onHome={jest.fn()} />);
    expect(screen.queryByTestId('result-powers-fired')).toBeNull();
  });
});
