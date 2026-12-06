// Spec 0013 AC-8, AC-9, AC-13, AC-14, AC-18: spotlight targets and their measure, the bubble's
// side, Skip with its confirm, the pause overlay's tutorial variant and the error panel's Skip
// this drill.
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { useEffect } from 'react';
import { StyleSheet, type HostInstance } from 'react-native';

import type { MatchRunner } from '@/match/runner';
import { aimStore, initialAimState } from '@/stores/aimStore';
import { coachStore, initialCoachState } from '@/stores/coachStore';
import { initialMatchState, matchStore } from '@/stores/matchStore';
import { ErrorPanel } from '@/ui/match/ErrorPanel';
import { PauseOverlay } from '@/ui/match/PauseOverlay';

import { CoachBubble } from '../CoachBubble';
import { SKIP_QUESTION, SkipConfirmPanel, SkipControl } from '../SkipTutorial';
import { useSpotlightKey } from '../SpotlightLayer';
import {
  bubblePlace,
  measureTarget,
  registeredSpotlightKeys,
  spotlightStore,
  useSpotlightTarget,
  type Rect,
} from '../spotlightTargets';

// The dim layer's canvas is never rendered here; only its key hook is.
jest.mock('@shopify/react-native-skia', () => ({}));

/** A stand in node that reports a fixed window rect. */
function fakeNode(r: Rect): HostInstance {
  return {
    measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) =>
      cb(r.x, r.y, r.width, r.height),
  } as unknown as HostInstance;
}

function Probe({ spot, rect }: { spot: string | readonly string[]; rect: Rect }) {
  const { setNode } = useSpotlightTarget(spot);
  useEffect(() => setNode(fakeNode(rect)), [setNode, rect]);
  return null;
}

beforeEach(() => {
  jest.useFakeTimers();
  coachStore.setState(initialCoachState, true);
  matchStore.setState(initialMatchState, true);
  aimStore.setState(initialAimState);
  spotlightStore.setState({ key: null, layoutTick: 0, place: 'top' });
});
afterEach(() => jest.useRealTimers());

describe('spotlight targets (AC-8)', () => {
  it('registers on mount, under every key given, and unregisters on unmount', async () => {
    const view = await render(
      <Probe spot={['rival-chip:1', 'shot-clock:1']} rect={{ x: 0, y: 0, width: 1, height: 1 }} />,
    );
    expect(registeredSpotlightKeys()).toEqual(
      expect.arrayContaining(['rival-chip:1', 'shot-clock:1']),
    );
    await view.unmount();
    expect(registeredSpotlightKeys()).not.toContain('rival-chip:1');
  });

  it('measures one card, and one box around several', async () => {
    await render(
      <>
        <Probe spot="hand-card:a" rect={{ x: 10, y: 500, width: 60, height: 90 }} />
        <Probe spot="hand-card:b" rect={{ x: 50, y: 510, width: 60, height: 90 }} />
      </>,
    );
    await expect(measureTarget('hand-card:a')).resolves.toEqual({
      x: 10,
      y: 500,
      width: 60,
      height: 90,
    });
    await expect(measureTarget('hand-cards:a,b')).resolves.toEqual({
      x: 10,
      y: 500,
      width: 100,
      height: 100,
    });
    await expect(measureTarget('draw-pile')).resolves.toBeNull();
  });

  it('asks for a measure when a spotlit target mounts', async () => {
    spotlightStore.setState({ key: 'color-picker' });
    await render(<Probe spot="color-picker" rect={{ x: 0, y: 0, width: 1, height: 1 }} />);
    expect(spotlightStore.getState().layoutTick).toBeGreaterThan(0);
  });

  it('spotlights the color picker while it is open, else the step target', async () => {
    await act(async () => coachStore.setState({ target: 'hand-card:x' }));
    const { result } = await renderHook(() => useSpotlightKey());
    expect(result.current).toBe('hand-card:x');
    await act(async () => matchStore.setState({ overlay: 'colorPicker' }));
    expect(result.current).toBe('color-picker');
  });

  it('moves to the aim target while you aim a power, and back after', async () => {
    await act(async () => coachStore.setState({ target: 'fire-power', aimTarget: 'rival-chip:1' }));
    const { result } = await renderHook(() => useSpotlightKey());
    expect(result.current).toBe('fire-power');
    await act(async () => aimStore.getState().start('freeze'));
    expect(result.current).toBe('rival-chip:1');
    await act(async () => aimStore.setState(initialAimState));
    expect(result.current).toBe('fire-power');
  });
});

describe('bubble placement (AC-9)', () => {
  it('goes to the half farther from the target, top with none', () => {
    expect(bubblePlace(null, 800)).toBe('top');
    expect(bubblePlace({ x: 0, y: 600, width: 50, height: 80 }, 800)).toBe('top');
    expect(bubblePlace({ x: 0, y: 60, width: 50, height: 80 }, 800)).toBe('bottom');
  });

  it('sits low when the store says bottom, and steps aside while paused', async () => {
    await act(async () => coachStore.setState({ line: 'Tap the deck.' }));
    await act(async () => spotlightStore.setState({ place: 'bottom' }));
    await render(<CoachBubble onNext={jest.fn()} />);
    const slot = screen.getByTestId('coach-bubble-slot');
    const style = StyleSheet.flatten(slot.props.style) as { top?: number; bottom?: number };
    expect(style.bottom).toBeGreaterThan(0);
    expect(style.top).toBeUndefined();
    await act(async () => matchStore.setState({ overlay: 'pause' }));
    expect(screen.queryByTestId('coach-bubble')).toBeNull();
  });

  it('lets taps through to the table unless it shows Next', async () => {
    await act(async () => coachStore.setState({ line: 'Fire your power.', showNext: false }));
    await render(<CoachBubble onNext={jest.fn()} />);
    expect(screen.getByTestId('coach-bubble').props.pointerEvents).toBe('none');
    await act(async () => coachStore.setState({ showNext: true }));
    expect(screen.getByTestId('coach-bubble').props.pointerEvents).toBe('auto');
  });
});

describe('Skip (AC-13)', () => {
  it('shows on a first run and calls back', async () => {
    const onSkip = jest.fn();
    await render(<SkipControl onSkip={onSkip} />);
    await fireEvent.press(screen.getByTestId('tutorial-skip'));
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it('is absent on a replay, while paused and under a panel', async () => {
    await act(async () => coachStore.setState({ mode: 'replay' }));
    await render(<SkipControl onSkip={jest.fn()} />);
    expect(screen.queryByTestId('tutorial-skip')).toBeNull();
    await act(async () => coachStore.setState({ mode: 'first', panel: 'skipConfirm' }));
    expect(screen.queryByTestId('tutorial-skip')).toBeNull();
    await act(async () => {
      coachStore.setState({ panel: 'none' });
      matchStore.setState({ overlay: 'pause' });
    });
    expect(screen.queryByTestId('tutorial-skip')).toBeNull();
  });

  it('confirms with the question, Skip and Keep learning', async () => {
    const onConfirm = jest.fn();
    const onCancel = jest.fn();
    await act(async () => coachStore.setState({ panel: 'skipConfirm' }));
    await render(<SkipConfirmPanel onConfirm={onConfirm} onCancel={onCancel} />);
    expect(screen.getByTestId('skip-confirm-panel')).toHaveTextContent(SKIP_QUESTION, {
      exact: false,
    });
    await fireEvent.press(screen.getByTestId('skip-cancel'));
    await fireEvent.press(screen.getByTestId('skip-confirm'));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});

describe('pause overlay, tutorial variant (AC-14)', () => {
  const runner = { resume: jest.fn() } as unknown as MatchRunner;

  it('shows Resume, Skip tutorial and Leave, and no Restart, Quit or table line', async () => {
    const onQuit = jest.fn();
    const onSkip = jest.fn();
    await act(async () => matchStore.setState({ overlay: 'pause' }));
    await render(
      <PauseOverlay runner={runner} onQuit={onQuit} variant="tutorial" onSkipTutorial={onSkip} />,
    );
    expect(screen.getByTestId('resume-button')).toBeTruthy();
    for (const id of ['restart-button', 'quit-button', 'pause-table-line']) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
    await fireEvent.press(screen.getByTestId('pause-skip-tutorial'));
    await fireEvent.press(screen.getByTestId('tutorial-leave'));
    expect(onSkip).toHaveBeenCalledTimes(1);
    expect(onQuit).toHaveBeenCalledTimes(1);
  });

  it('has no Skip tutorial on a replay', async () => {
    await act(async () => matchStore.setState({ overlay: 'pause' }));
    await render(<PauseOverlay runner={runner} onQuit={jest.fn()} variant="tutorial" />);
    expect(screen.queryByTestId('pause-skip-tutorial')).toBeNull();
    expect(screen.getByTestId('tutorial-leave')).toBeTruthy();
  });
});

describe('error panel in the tutorial (AC-18)', () => {
  it('offers Skip this drill instead of New match', async () => {
    const onSkipDrill = jest.fn();
    await act(async () => matchStore.setState({ status: 'error', overlay: 'error' }));
    await render(
      <ErrorPanel onNewMatch={jest.fn()} onHome={jest.fn()} onSkipDrill={onSkipDrill} />,
    );
    expect(screen.queryByTestId('new-match-button')).toBeNull();
    await fireEvent.press(screen.getByTestId('drill-skip-error'));
    expect(onSkipDrill).toHaveBeenCalledTimes(1);
  });
});
