// Spec 0011 feel slice (AC-10 flight, AC-11 pulse, AC-12 heat, AC-14 blast): the pulse, spark and
// heat math, where the token sits and flies, the flight hiding the receiver's token until it
// lands, the blast's flash, shake and Reduce Motion glyph, and the safety caps on the tokens.
import { act, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import * as Reanimated from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';

import type { EventBatch, FilteredEvent } from '@/match/events';
import type { MatchRunner } from '@/match/runner';
import {
  bombFlight,
  bombMoments,
  bombSpot,
  chipSizes,
  LIGHT_FROM,
  recordChipSize,
} from '@/render/table/bombSpot';
import { bombTokenBox, rivalChipBox, yourChipBox } from '@/render/table/layout';
import {
  bombPulse,
  haloLevel,
  heatLevel,
  heatPeriod,
  heatSteady,
  sparkAngle,
} from '@/ui/match/BombToken';
import { bombFx, effects } from '@/ui/theme';

import { BLAST_LIFE_MS, BombBlast, burstPoints, SHAKE_STEPS } from '../BombBlast';
import { BombFlight } from '../BombFlight';

jest.mock('@shopify/react-native-skia', () => {
  const { View: RNView } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Canvas: ({ children }: { children?: ReactNode }) => <RNView testID="skia">{children}</RNView>,
    Circle: () => null,
  };
});
jest.mock('../WinBurst', () => ({
  BURST_LIFE_S: 1.4,
  WinBurst: ({ budget }: { budget: number }) => {
    const { View: RNView } = jest.requireActual<typeof import('react-native')>('react-native');
    return budget > 0 ? <RNView testID={`sparks-${budget}`} /> : null;
  },
}));

const HIDDEN = { includeHiddenElements: true };

function fakeRunner() {
  const listeners = new Set<(b: EventBatch) => void>();
  const runner = {
    subscribe: (fn: (b: EventBatch) => void) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  } as unknown as MatchRunner;
  let id = 0;
  const emit = async (events: FilteredEvent[], durations: number[], generation = 1) => {
    const batch = {
      id: ++id,
      generation,
      startAt: 0,
      events,
      durations,
      view: { seats: [{}, {}, {}] },
      immediate: false,
    } as unknown as EventBatch;
    await act(async () => {
      for (const fn of listeners) fn(batch);
    });
  };
  return { runner, emit };
}

async function advance(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
}

beforeEach(() => {
  chipSizes.reset();
  bombFlight.reset();
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('the urgent pulse and spark (AC-11)', () => {
  it('beats once per second from left % 1000, only while urgent and not reduced', () => {
    expect(bombPulse(4999, false)).toBeCloseTo(0.999);
    expect(bombPulse(4500, false)).toBeCloseTo(0.5);
    expect(bombPulse(4001, false)).toBeCloseTo(0.001);
    expect(bombPulse(6000, false)).toBe(0);
    expect(bombPulse(0, false)).toBe(0);
    expect(bombPulse(4500, true)).toBe(0);
  });

  it('shows the halo only while urgent: pulsing, or steady under Reduce Motion', () => {
    const [low, high] = bombFx.urgentHalo;
    expect(haloLevel(4999, false)).toBeCloseTo(low + (high - low) * 0.999);
    expect(haloLevel(4001, false)).toBeCloseTo(low, 2);
    expect(haloLevel(4500, true)).toBe(high);
    expect(haloLevel(8000, false)).toBe(0);
    expect(haloLevel(0, true)).toBe(0);
  });

  it('puts the spark at the burning end: twelve o clock when full, walking back as it burns', () => {
    expect(sparkAngle(1)).toBeCloseTo(Math.PI * 1.5);
    expect(sparkAngle(0.25)).toBeCloseTo(0);
    expect(sparkAngle(0)).toBeCloseTo(-Math.PI / 2);
    expect(sparkAngle(2)).toBeCloseTo(Math.PI * 1.5);
  });
});

describe('your heat glow (AC-12)', () => {
  const [slow, fast] = bombFx.heatPulseMs;

  it('quickens from 1200 ms at a full fuse to 300 ms at 1 s left', () => {
    expect(heatPeriod(18_000, 18_000)).toBe(slow);
    expect(heatPeriod(1000, 18_000)).toBe(fast);
    expect(heatPeriod(400, 18_000)).toBe(fast);
    expect(heatPeriod(9500, 18_000)).toBeCloseTo((slow + fast) / 2);
    // Monotonic: never slows down as the fuse burns.
    let last = Infinity;
    for (let left = 18_000; left >= 0; left -= 250) {
      const p = heatPeriod(left, 18_000);
      expect(p).toBeLessThanOrEqual(last);
      last = p;
    }
  });

  it('pulses between the floor and full', () => {
    expect(heatLevel(0)).toBeCloseTo(1);
    expect(heatLevel(0.5)).toBeCloseTo(bombFx.heatFloor);
    expect(heatLevel(1)).toBeCloseTo(1);
  });

  it('under Reduce Motion is steady and rises as the fuse burns', () => {
    expect(heatSteady(18_000, 18_000)).toBeCloseTo(bombFx.heatFloor);
    expect(heatSteady(0, 18_000)).toBeCloseTo(1);
    expect(heatSteady(9000, 18_000)).toBeGreaterThan(heatSteady(12_000, 18_000));
  });
});

describe('where the token sits (AC-10, AC-14)', () => {
  it('reads the bomb moments at their offsets', () => {
    const events: FilteredEvent[] = [
      { type: 'turnStarted', at: 1, seat: 1, turnCount: 2 },
      { type: 'bombLit', at: 1, holder: 1, fuseMs: 18_000 },
      { type: 'bombPassed', at: 1, from: 1, to: 2 },
      { type: 'bombExploded', at: 1, holder: 2 },
    ];
    expect(bombMoments({ events, durations: [100, 500, 0, 0] })).toEqual([
      { kind: 'lit', delayMs: 100, to: 1 },
      { kind: 'passed', delayMs: 600, from: 1, to: 2 },
      { kind: 'blast', delayMs: 600, holder: 2 },
    ]);
  });

  it("aims at the token over the seat's measured chip, the same box the layout test checks", () => {
    recordChipSize(2, { w: 90, h: 36 });
    const box = bombTokenBox(rivalChipBox(3, 2, 90, 36));
    expect(bombSpot(3, 2)).toEqual({
      x: (box.left + box.right) / 2,
      y: (box.top + box.bottom) / 2,
    });
    recordChipSize(0, { w: 120, h: 36 });
    const yours = bombTokenBox(yourChipBox(120, 36));
    expect(bombSpot(3, 0).x).toBe((yours.left + yours.right) / 2);
  });

  it('uses a typical chip until measured, and ignores sub point changes', () => {
    expect(Number.isFinite(bombSpot(4, 3).x)).toBe(true);
    recordChipSize(1, { w: 90, h: 36 });
    const first = chipSizes.get();
    recordChipSize(1, { w: 90.2, h: 36 });
    expect(chipSizes.get()).toBe(first);
  });
});

describe('the flight (AC-10)', () => {
  beforeEach(() => jest.useFakeTimers());

  it('a pass flies at once from the old holder and hides the new holder token until it lands', async () => {
    const { runner, emit } = fakeRunner();
    await render(<BombFlight runner={runner} />);
    await emit(
      [
        { type: 'cardsPlayed', at: 1, seat: 1, cards: [5] } as FilteredEvent,
        { type: 'bombPassed', at: 1, from: 1, to: 2 },
      ],
      [300, 0],
    );
    expect(bombFlight.get()?.seat).toBe(2);
    await advance(0);
    expect(screen.getAllByTestId('bomb-flight', HIDDEN)).toHaveLength(1);
    await advance(bombFx.flightMs);
    expect(screen.queryByTestId('bomb-flight', HIDDEN)).toBeNull();
    expect(bombFlight.get()).toBeNull();
  });

  it('a light waits for the Bomb card to land, then flies from the discard', async () => {
    const { runner, emit } = fakeRunner();
    await render(<BombFlight runner={runner} />);
    await emit(
      [
        { type: 'turnStarted', at: 1, seat: 1, turnCount: 2 },
        { type: 'bombLit', at: 1, holder: 1, fuseMs: 18_000 },
      ],
      [400, 500],
    );
    expect(bombFlight.get()?.seat).toBe(1);
    await advance(399);
    expect(screen.queryByTestId('bomb-flight', HIDDEN)).toBeNull();
    await advance(1);
    expect(screen.getByTestId('bomb-flight', HIDDEN)).toBeTruthy();
    expect(LIGHT_FROM).toEqual({ x: 250, y: 390 });
    await advance(bombFx.flightMs);
    expect(bombFlight.get()).toBeNull();
  });

  it('does not fly under Reduce Motion: the token just shows', async () => {
    jest.spyOn(Reanimated, 'useReducedMotion').mockReturnValue(true);
    const { runner, emit } = fakeRunner();
    await render(<BombFlight runner={runner} />);
    await emit([{ type: 'bombPassed', at: 1, from: 1, to: 2 }], [0]);
    await advance(50);
    expect(bombFlight.get()).toBeNull();
    expect(screen.queryByTestId('bomb-flight', HIDDEN)).toBeNull();
  });

  it('a blast drops a flight still in the air', async () => {
    const { runner, emit } = fakeRunner();
    await render(<BombFlight runner={runner} />);
    await emit([{ type: 'bombPassed', at: 1, from: 1, to: 2 }], [0]);
    await advance(100);
    await emit([{ type: 'bombExploded', at: 2, holder: 2 }], [0]);
    expect(bombFlight.get()).toBeNull();
    expect(screen.queryByTestId('bomb-flight', HIDDEN)).toBeNull();
  });
});

describe('the blast (AC-14)', () => {
  beforeEach(() => jest.useFakeTimers());
  const blast: FilteredEvent[] = [{ type: 'bombExploded', at: 9, holder: 1 }];
  const fakeShake = () =>
    ({ set: jest.fn() }) as unknown as SharedValue<number> & { set: jest.Mock };

  it('bursts, rings, flashes and shakes at the holder, then clears', async () => {
    const { runner, emit } = fakeRunner();
    const shake = fakeShake();
    await render(
      <View>
        <BombBlast runner={runner} shake={shake} />
      </View>,
    );
    await emit(blast, [0]);
    await advance(0);
    expect(screen.getByTestId('bomb-blast', HIDDEN)).toBeTruthy();
    expect(screen.getByTestId('bomb-flash', HIDDEN)).toBeTruthy();
    expect(screen.getByTestId('skia', HIDDEN)).toBeTruthy();
    const sparks = Math.round(effects.high.particleBudget * bombFx.burstShare);
    expect(screen.getByTestId(`sparks-${sparks}`, HIDDEN)).toBeTruthy();
    expect(shake.set).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('bomb-burst-glyph', HIDDEN)).toBeNull();

    await advance(BLAST_LIFE_MS);
    expect(screen.queryByTestId('bomb-blast', HIDDEN)).toBeNull();
  });

  it('under Reduce Motion shows only a fading burst glyph: no flash, sparks, ring or shake', async () => {
    jest.spyOn(Reanimated, 'useReducedMotion').mockReturnValue(true);
    const { runner, emit } = fakeRunner();
    const shake = fakeShake();
    await render(<BombBlast runner={runner} shake={shake} />);
    await emit(blast, [0]);
    await advance(0);
    expect(screen.getByTestId('bomb-burst-glyph', HIDDEN)).toBeTruthy();
    expect(screen.queryByTestId('bomb-flash', HIDDEN)).toBeNull();
    expect(screen.queryByTestId('skia', HIDDEN)).toBeNull();
    expect(shake.set).not.toHaveBeenCalled();
  });

  it('a new match clears a blast still showing', async () => {
    const { runner, emit } = fakeRunner();
    await render(<BombBlast runner={runner} shake={fakeShake()} />);
    await emit(blast, [0]);
    await advance(0);
    await emit([{ type: 'turnStarted', at: 0, seat: 0, turnCount: 1 }], [0], 2);
    expect(screen.queryByTestId('bomb-blast', HIDDEN)).toBeNull();
  });
});

describe('feel tokens stay safe (AC-14)', () => {
  it('flashes at most 120 ms at a capped opacity', () => {
    expect(bombFx.flashMs).toBeLessThanOrEqual(120);
    expect(bombFx.flashOpacity).toBeLessThanOrEqual(0.4);
  });

  it('shakes about 250 ms, within its size, and settles back to 0', () => {
    expect(bombFx.shakeMs).toBeGreaterThanOrEqual(200);
    expect(bombFx.shakeMs).toBeLessThanOrEqual(300);
    expect(SHAKE_STEPS.at(-1)).toBe(0);
    expect(Math.max(...SHAKE_STEPS.map(Math.abs))).toBe(bombFx.shakePx);
  });

  it('flies in about 350 ms and keeps the sparks inside every tier budget', () => {
    expect(bombFx.flightMs).toBe(350);
    for (const tier of Object.values(effects)) {
      expect(Math.round(tier.particleBudget * bombFx.burstShare)).toBeLessThanOrEqual(
        tier.particleBudget,
      );
    }
  });

  it('draws an 8 spike burst glyph', () => {
    expect(burstPoints(10, 10, 5).split(' ')).toHaveLength(16);
  });
});
