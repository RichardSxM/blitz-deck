// Shot Clock on the table (spec 0010 AC-8 to AC-14): the urgency math, the chip ring and your
// hand bar with its digits, the timeout callouts and their spoken lines, the spoken warning, the
// result panel's "Timeouts" line, and a pause through the app state path.
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { AccessibilityInfo, AppState, type AppStateStatus } from 'react-native';

import { createMatch, resolveRules, view, type PlayerView } from '@/engine';
import type { FilteredEvent } from '@/match/events';
import { makeHarness } from '@/match/__tests__/support/harness';
import { screenReaderOn } from '@/services/screenReader';
import { initialMatchState, matchStore, type ResultSummary } from '@/stores/matchStore';
import { PlayerChip } from '@/ui/PlayerChip';
import { names } from '@/ui/theme';

import { calloutsFor, timeoutLine } from '../Callouts';
import { ResultPanel } from '../ResultPanel';
import { announceWarning, clockDigit, HandClock, isUrgent, pulseLevel } from '../ShotClock';
import { useMatchLifecycle } from '../useMatchLifecycle';

jest.mock('@/services/screenReader', () => ({ screenReaderOn: jest.fn(() => false) }));

const readerOn = screenReaderOn as jest.Mock;
/** The clock visuals are hidden from screen readers (the chip label and callouts speak). */
const HIDDEN = { includeHiddenElements: true };
const CLOCK = { originMs: 0, pausedTotalMs: 0, pausedAtMs: null, offsetMs: 0 };

/** A Blitz view (clock on), seat `current` in `choose` with its clock running to `deadline`. */
function clockView(current: number, deadline: number | null): PlayerView {
  const { state } = createMatch({
    seed: 5,
    rules: resolveRules('classic', { seats: 2, twists: { shotClock: true } }),
  });
  state.current = current;
  state.turn = { stage: 'choose', after: 'choose', drawnCard: null, deadline };
  return view(state, 0);
}

async function publish(partial: Partial<typeof initialMatchState>) {
  await act(async () => {
    matchStore.setState({ ...initialMatchState, ...partial }, true);
  });
}

beforeEach(() => {
  matchStore.setState(initialMatchState, true);
  readerOn.mockReturnValue(false);
});
afterEach(() => jest.restoreAllMocks());

describe('urgency (AC-11)', () => {
  it('is urgent at 3 s or less, never at 0', () => {
    expect(isUrgent(3001)).toBe(false);
    expect(isUrgent(3000)).toBe(true);
    expect(isUrgent(1)).toBe(true);
    expect(isUrgent(0)).toBe(false);
  });

  it('shows ceil(left / 1000) while urgent and never 0', () => {
    expect([3000, 2999, 2001, 2000, 1500, 1, 0, 3500].map(clockDigit)).toEqual([
      3, 3, 3, 2, 2, 1, 0, 0,
    ]);
  });

  it('pulses with the time left, once per second, and holds steady under Reduce Motion', () => {
    // The same phase each second: the beat follows the deadline, not the wall clock.
    expect(pulseLevel(2999, false)).toBeCloseTo(pulseLevel(1999, false));
    expect(pulseLevel(2999, false)).toBeGreaterThan(pulseLevel(2100, false));
    expect(pulseLevel(2999, true)).toBe(pulseLevel(2100, true));
  });
});

describe('the clock visuals (AC-9, AC-10)', () => {
  it('your turn shows the hand bar; a rival turn does not', async () => {
    await publish({ status: 'playing', view: clockView(0, 6000), clock: CLOCK });
    await render(<HandClock />);
    expect(screen.getByTestId('clock-bar', HIDDEN)).toBeTruthy();
    // The digits mount only once a frame finds the clock urgent (no frames run in Jest).
    expect(screen.queryByTestId('clock-digits', HIDDEN)).toBeNull();

    await publish({ status: 'playing', view: clockView(1, 6000), clock: CLOCK });
    expect(screen.queryByTestId('clock-bar', HIDDEN)).toBeNull();
  });

  it('hides while the deadline is null (the turn settling) and once the match is over', async () => {
    await publish({ status: 'playing', view: clockView(0, null), clock: CLOCK });
    await render(<HandClock />);
    expect(screen.queryByTestId('clock-bar', HIDDEN)).toBeNull();
    await publish({ status: 'over', view: clockView(0, 6000), clock: CLOCK });
    expect(screen.queryByTestId('clock-bar', HIDDEN)).toBeNull();
  });

  it("the active chip's ring shows while the deadline runs, beside the stack alert", async () => {
    await publish({ status: 'playing', view: clockView(1, 6000), clock: CLOCK });
    await render(
      <PlayerChip name="Volt" cardCount={5} active alert clock testID="opponent-chip-1" />,
    );
    const ring = screen.getByTestId('clock-ring-1', HIDDEN);
    await fireEvent(ring, 'layout', { nativeEvent: { layout: { width: 140, height: 50 } } });
    expect(screen.getByTestId('chip-alert-ring')).toBeTruthy();

    await publish({ status: 'playing', view: clockView(1, null), clock: CLOCK });
    expect(screen.queryByTestId('clock-ring-1', HIDDEN)).toBeNull();
  });
});

describe('the timeout moment (AC-12)', () => {
  const batch = (events: FilteredEvent[]) => ({ events, durations: events.map(() => 300) });

  it('"Time\'s up!" pops at the seat for a turn timeout, "Kept" for a drawn card', () => {
    const up = calloutsFor(
      batch([
        { type: 'timeout', at: 6000, seat: 1, stage: 'choose' },
        { type: 'cardDrawn', at: 6000, seat: 1, card: null, reason: 'timeout' },
      ]),
    );
    expect(up.map((c) => [c.kind, c.text, c.seat])).toEqual([['timeUp', names.clock.timeUp, 1]]);
    const kept = calloutsFor(batch([{ type: 'timeout', at: 1, seat: 0, stage: 'drawnDecision' }]));
    expect(kept.map((c) => [c.kind, c.text, c.seat])).toEqual([['kept', names.clock.kept, 0]]);
  });

  it('speaks one line per timeout batch, with the amount from the same batch', () => {
    const seatNames = ['You', 'Volt'];
    expect(
      timeoutLine(
        [
          { type: 'timeout', at: 1, seat: 0, stage: 'choose' },
          { type: 'cardDrawn', at: 1, seat: 0, card: 7, reason: 'timeout' },
        ],
        seatNames,
      ),
    ).toBe("Time's up, you drew 1");
    expect(
      timeoutLine(
        [
          { type: 'timeout', at: 1, seat: 0, stage: 'choose' },
          { type: 'penaltyTaken', at: 1, seat: 0, amount: 4, drawn: 4 },
        ],
        seatNames,
      ),
    ).toBe("Time's up, you took 4");
    expect(
      timeoutLine([{ type: 'timeout', at: 1, seat: 0, stage: 'drawnDecision' }], seatNames),
    ).toBe('Kept');
    expect(timeoutLine([{ type: 'timeout', at: 1, seat: 1, stage: 'choose' }], seatNames)).toBe(
      'Volt ran out of time',
    );
    // A rival's "Kept" is shown, never spoken; a batch with no timeout says nothing here.
    expect(
      timeoutLine([{ type: 'timeout', at: 1, seat: 1, stage: 'drawnDecision' }], seatNames),
    ).toBeNull();
    expect(timeoutLine([{ type: 'turnStarted', at: 1, seat: 1, turnCount: 2 }], seatNames)).toBe(
      null,
    );
  });
});

describe('the spoken warning (AC-13)', () => {
  it('says "3 seconds" politely only with a screen reader on', () => {
    const say = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockImplementation(() => undefined);
    announceWarning();
    expect(say).not.toHaveBeenCalled();
    readerOn.mockReturnValue(true);
    announceWarning();
    expect(say).toHaveBeenCalledWith('3 seconds', { queue: true, priority: 'low' });
  });
});

describe('the result line (AC-14)', () => {
  const summary = (timeouts: number | null): ResultSummary => ({
    rows: [{ seat: 0, name: 'You', place: 1, cardsLeft: 0 }],
    you: { cardsPlayed: 5, stacksPassed: 0, blitzMisses: 0 },
    longestChain: timeouts === null ? null : 1,
    powersFired: timeouts === null ? null : 0,
    slams: timeouts === null ? null : 0,
    timeouts,
    blasts: timeouts === null ? null : 0,
    matchTimeMs: 1000,
    turnCount: 9,
    reason: 'out',
    youWon: true,
    award: null,
    bonusClaimed: false,
  });

  it.each([
    [2, true],
    [0, false],
    [null, false],
  ] as const)('timeouts %p shows the line: %p', async (timeouts, shown) => {
    await publish({ status: 'over', overlay: 'result', result: summary(timeouts) });
    await render(<ResultPanel onRematch={jest.fn()} onHome={jest.fn()} />);
    expect(screen.queryByTestId('result-timeouts') !== null).toBe(shown);
    if (shown) expect(screen.getByLabelText(`${names.clock.timeouts}: 2`)).toBeTruthy();
  });
});

describe('pause through the app state (AC-8)', () => {
  it('leaving the app freezes the clock; the timeout lands 2 s of active time after resume', async () => {
    const app: ((state: AppStateStatus) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_e, handler) => {
      app.push(handler as (state: AppStateStatus) => void);
      return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
    });
    const h = makeHarness({ mode: 'blitz', seats: 2, seed: 11 });
    h.runner.start();
    await renderHook(() => useMatchLifecycle(h.runner, jest.fn()));

    // Your clean turn: no slam or BLITZ! window pending, so the next deadline is yours.
    let deadline: number | null = null;
    for (let i = 0; i < 30_000 && deadline === null; i++) {
      h.sched.advance(10);
      const v = h.store.getState().view;
      if (
        v?.current === 0 &&
        v.turn.stage === 'choose' &&
        v.turn.deadline !== null &&
        v.slamWindow === null &&
        v.blitzDeadlines.length === 0 &&
        v.turn.deadline - h.sched.now >= 2500
      ) {
        deadline = v.turn.deadline;
      }
    }
    if (deadline === null) throw new Error('no clean turn of yours');
    const timedOut = () =>
      h.batches.flatMap((b) => b.events).some((e) => e.type === 'timeout' && e.seat === 0);

    h.sched.advance(deadline - 2000 - h.sched.now);
    app.at(-1)?.('background');
    expect(h.store.getState().status).toBe('paused');
    h.sched.advance(60_000);
    app.at(-1)?.('active');
    expect(timedOut()).toBe(false);

    h.runner.resume();
    h.sched.advance(1999);
    expect(timedOut()).toBe(false);
    h.sched.advance(81);
    expect(timedOut()).toBe(true);
  });
});
