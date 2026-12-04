// Spec 0008 AC-12, AC-13, AC-17: the fire control and aim mode. A meter tap only enters aim
// mode; the target tap or confirm sends exactly one `firePower`; Back, pause, a hand change or
// the stage leaving `choose` end it with nothing sent; a blocked meter shows its reason.
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { AccessibilityInfo } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import {
  builtTwists,
  createMatch,
  legalPlays,
  resolveRules,
  view,
  type CardId,
  type LegalPlays,
  type PlayerView,
} from '@/engine';
import type { MatchRunner } from '@/match/runner';
import { Hand } from '@/render/table/Hand';
import { Opponents } from '@/render/table/Opponents';
import { createTimeline } from '@/render/table/timeline';
import { aimStore, initialAimState } from '@/stores/aimStore';
import { initialMatchState, matchStore } from '@/stores/matchStore';
import { powerWords } from '@/ui/theme';

import { AimBar, FireControl, useAimGuard } from '../FireControl';
import { tapGesture } from '@/render/table/__tests__/support/tap';

type FakeRunner = MatchRunner & { firePower: jest.Mock; tapCard: jest.Mock };

function fakeRunner(): FakeRunner {
  return {
    firePower: jest.fn(),
    tapCard: jest.fn(),
    playChain: jest.fn(),
    onShake: () => () => {},
  } as unknown as FakeRunner;
}

/** A Blitz table where you are `you` (seat 0), with a full meter on your `choose` turn. */
function blitzView(you: 'frostbyte' | 'ember' | 'glitch' | 'aegis'): PlayerView {
  const rest = (['frostbyte', 'ember', 'glitch', 'aegis'] as const).filter((c) => c !== you);
  const { state } = createMatch({
    seed: 11,
    rules: resolveRules('classic', { seats: 4, twists: builtTwists() }),
    characters: [you, ...rest],
  });
  const v = view(state, 0);
  return {
    ...v,
    current: 0,
    turn: { ...v.turn, stage: 'choose' },
    meter: v.rules.meterMax,
  };
}

async function publish(v: PlayerView, hints: Partial<LegalPlays> = {}, status = 'playing') {
  await act(async () => {
    matchStore.setState({
      ...initialMatchState,
      status: status as 'playing',
      mode: 'blitz',
      view: v,
      hints: { ...legalPlays(v), ...hints },
      seatMeta: [
        { name: 'You', tag: null },
        { name: 'Volt', tag: 'Aggro' },
        { name: 'Nova', tag: 'Careful' },
        { name: 'Pixel', tag: 'Chaos' },
      ],
    });
  });
}

function Hud({ runner }: { runner: MatchRunner }) {
  useAimGuard();
  return (
    <>
      <FireControl runner={runner} meterWidth={72} />
      <AimBar runner={runner} />
    </>
  );
}

function inRoot(ui: ReactElement): ReactElement {
  return <GestureHandlerRootView style={{ flex: 1 }}>{ui}</GestureHandlerRootView>;
}

function makeTimeline() {
  return createTimeline({
    now: () => 0,
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  matchStore.setState(initialMatchState, true);
  aimStore.setState(initialAimState);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('fire control (AC-12, AC-17)', () => {
  it('is a plain meter with the emblem until the power can fire', async () => {
    const v = { ...blitzView('aegis'), meter: 2 };
    await publish(v);
    await render(<Hud runner={fakeRunner()} />);
    expect(screen.getByTestId('blitz-meter')).toBeTruthy();
    expect(screen.queryByTestId('fire-power')).toBeNull();
  });

  it('enters aim mode on tap, sends nothing, and announces the prompt', async () => {
    const runner = fakeRunner();
    await publish(blitzView('aegis'), { canFirePower: true, fireBlock: null });
    await render(<Hud runner={runner} />);
    const fire = screen.getByTestId('fire-power');
    expect(fire.props.accessibilityLabel).toBe('Fire Shield');

    await fireEvent.press(fire);
    expect(aimStore.getState().power).toBe('shield');
    expect(runner.firePower).not.toHaveBeenCalled();
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith('Shield, confirm');
    expect(screen.getByTestId('aim-prompt')).toHaveTextContent('Shield, confirm');
  });

  it('offers "Fire {power}" as an accessibility action that enters aim mode', async () => {
    await publish(blitzView('frostbyte'), { canFirePower: true, fireBlock: null });
    await render(<Hud runner={fakeRunner()} />);
    const fire = screen.getByTestId('fire-power');
    expect(fire.props.accessibilityActions).toEqual([{ name: 'fire', label: 'Fire Freeze' }]);
    await fireEvent(fire, 'accessibilityAction', { nativeEvent: { actionName: 'fire' } });
    expect(aimStore.getState().power).toBe('freeze');
  });

  it('cannot be tapped while a slide is in progress', async () => {
    await publish(blitzView('aegis'), { canFirePower: true, fireBlock: null });
    await render(<Hud runner={fakeRunner()} />);
    await act(async () => aimStore.getState().setSliding(true));
    await fireEvent.press(screen.getByTestId('fire-power'));
    expect(aimStore.getState().power).toBeNull();
  });

  it('shows the reason line for a blocked full meter, then hides it, sending nothing', async () => {
    const runner = fakeRunner();
    await publish(blitzView('ember'), { canFirePower: false, fireBlock: 'noCards' });
    await render(<Hud runner={runner} />);
    await fireEvent.press(screen.getByTestId('fire-power'));
    expect(screen.getByTestId('fire-reason')).toHaveTextContent(powerWords.fireBlock.noCards);
    expect(aimStore.getState().power).toBeNull();
    await act(async () => jest.advanceTimersByTime(powerWords.reasonLineMs));
    expect(screen.queryByTestId('fire-reason')).toBeNull();
    expect(runner.firePower).not.toHaveBeenCalled();
  });

  it('listens for the meter shake of a rejected fire, and stops on unmount', async () => {
    const off = jest.fn();
    const onShake = jest.fn(() => off);
    const runner = { ...fakeRunner(), onShake } as unknown as FakeRunner;
    await publish(blitzView('aegis'), { canFirePower: true, fireBlock: null });
    const r = await render(<Hud runner={runner} />);
    expect(onShake).toHaveBeenCalledTimes(1);
    const listener = (onShake.mock.calls[0] as unknown as [(t: 'meter' | 'draw') => void])[0];
    await act(async () => {
      listener('meter');
      listener('draw');
    });
    expect(screen.getByTestId('fire-power')).toBeTruthy();
    await r.unmount();
    expect(off).toHaveBeenCalledTimes(1);
  });
});

describe('aim mode (AC-12)', () => {
  it('Shield up fires once with no args', async () => {
    const runner = fakeRunner();
    await publish(blitzView('aegis'), { canFirePower: true, fireBlock: null });
    await render(<Hud runner={runner} />);
    await fireEvent.press(screen.getByTestId('fire-power'));
    expect(screen.getByTestId('power-confirm')).toHaveTextContent(powerWords.shieldUp);
    await fireEvent.press(screen.getByTestId('power-confirm'));
    expect(runner.firePower).toHaveBeenCalledTimes(1);
    expect(runner.firePower).toHaveBeenCalledWith(undefined, expect.any(Number));
    expect(aimStore.getState().power).toBeNull();
  });

  it('Back leaves the meter full and sends nothing', async () => {
    const runner = fakeRunner();
    await publish(blitzView('aegis'), { canFirePower: true, fireBlock: null });
    await render(<Hud runner={runner} />);
    await fireEvent.press(screen.getByTestId('fire-power'));
    await fireEvent.press(screen.getByTestId('power-cancel'));
    expect(aimStore.getState().power).toBeNull();
    expect(screen.queryByTestId('aim-bar')).toBeNull();
    expect(runner.firePower).not.toHaveBeenCalled();
  });

  it('ends with nothing sent on pause, a hand change, or the stage leaving choose', async () => {
    const runner = fakeRunner();
    const v = blitzView('aegis');
    const ready = { canFirePower: true, fireBlock: null };
    await publish(v, ready);
    await render(<Hud runner={runner} />);

    await fireEvent.press(screen.getByTestId('fire-power'));
    await publish(v, ready, 'paused');
    expect(aimStore.getState().power).toBeNull();

    await publish(v, ready);
    await fireEvent.press(screen.getByTestId('fire-power'));
    await publish({ ...v, hand: v.hand.slice(1) }, ready);
    expect(aimStore.getState().power).toBeNull();

    await publish(v, ready);
    await fireEvent.press(screen.getByTestId('fire-power'));
    await publish({ ...v, turn: { ...v.turn, stage: 'awaitingSettle' } }, ready);
    expect(aimStore.getState().power).toBeNull();
    expect(runner.firePower).not.toHaveBeenCalled();
  });
});

describe('rival targets (AC-12, AC-17)', () => {
  it('lets only a valid rival chip fire, by tap or by "Target with {power}"', async () => {
    const runner = fakeRunner();
    await publish(blitzView('frostbyte'), { canFirePower: true, powerTargets: [2, 3] });
    await act(async () => aimStore.getState().start('freeze'));
    await render(inRoot(<Opponents runner={runner} timeline={makeTimeline()} />));

    const off = screen.getByTestId('opponent-chip-1');
    expect(off.props.accessibilityRole).toBe('text');
    const on = screen.getByTestId('opponent-chip-2');
    expect(on.props.accessibilityRole).toBe('button');
    expect(on.props.accessibilityActions).toEqual([
      { name: 'target', label: 'Target with Freeze' },
    ]);

    await fireEvent(on, 'accessibilityAction', { nativeEvent: { actionName: 'target' } });
    expect(runner.firePower).toHaveBeenCalledWith({ target: 2 }, expect.any(Number));
    expect(aimStore.getState().power).toBeNull();
  });

  it('labels each rival chip with its character and power (AC-16)', async () => {
    await publish(blitzView('ember'));
    await render(inRoot(<Opponents runner={fakeRunner()} timeline={makeTimeline()} />));
    expect(screen.getByTestId('opponent-chip-1').props.accessibilityLabel).toMatch(
      /^Volt, Aggro, Frostbyte, Freeze, \d+ cards, meter 0 of \d+$/,
    );
    expect(
      screen.getByTestId('opponent-chip-1-emblem', { includeHiddenElements: true }),
    ).toBeTruthy();
  });
});

describe('Wildfire aim (AC-13, AC-17)', () => {
  it('toggles burnable cards up to the limit and burns them on confirm', async () => {
    const runner = fakeRunner();
    const v = blitzView('ember');
    const [a, b, c] = v.hand as [CardId, CardId, CardId];
    await publish(v, { canFirePower: true, powerCards: [a, b, c] });
    await act(async () => aimStore.getState().start('wildfire'));
    await render(
      inRoot(
        <>
          <Hand runner={runner} timeline={makeTimeline()} />
          <AimBar runner={runner} />
        </>,
      ),
    );

    expect(screen.getByTestId('power-confirm').props.accessibilityState?.disabled).toBe(true);
    const other = v.hand.find((id) => ![a, b, c].includes(id));
    if (other !== undefined) {
      expect(screen.getByTestId(`card-${other}`).props.accessibilityState.disabled).toBe(true);
    }

    await fireEvent(screen.getByTestId(`card-${a}`), 'accessibilityAction', {
      nativeEvent: { actionName: 'burn' },
    });
    await tapGesture(`card-tap-${b}`);
    expect(aimStore.getState().cards).toEqual([a, b]);
    // The limit is reached: the third burnable card dims and offers nothing.
    expect(screen.getByTestId(`card-${c}`).props.accessibilityState.disabled).toBe(true);
    await tapGesture(`card-tap-${c}`);
    expect(aimStore.getState().cards).toEqual([a, b]);
    expect(runner.tapCard).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('power-confirm'));
    expect(runner.firePower).toHaveBeenCalledWith({ cards: [a, b] }, expect.any(Number));
  });
});
