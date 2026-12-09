// Hot Potato Bomb on the table (spec 0011 AC-10 to AC-15): the fuse digit math, the token on the
// holder's chip, your heat glow, the 5 second warning, the callouts and spoken lines, the aim
// mode surviving a blast, and the result panel's "Blasts" line.
import { act, render, renderHook, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { builtTwists, createMatch, resolveRules, view, type PlayerView } from '@/engine';
import type { FilteredEvent } from '@/match/events';
import type { MatchRunner } from '@/match/runner';
import { screenReaderOn } from '@/services/screenReader';
import { aimStore } from '@/stores/aimStore';
import { initialMatchState, matchStore, type ResultSummary } from '@/stores/matchStore';
import { chipLabel, PlayerChip } from '@/ui/PlayerChip';
import { names } from '@/ui/theme';

import { BombHeat, bombDigit, bombUrgent, secondsWords, warnOnce } from '../BombToken';
import { blastDraws, bombLines, calloutsFor } from '../Callouts';
import { useAimGuard } from '../FireControl';
import { ResultPanel } from '../ResultPanel';

jest.mock('@/services/screenReader', () => ({ screenReaderOn: jest.fn(() => false) }));

const readerOn = screenReaderOn as jest.Mock;
const HIDDEN = { includeHiddenElements: true };
const CLOCK = { originMs: 0, pausedTotalMs: 0, pausedAtMs: null, offsetMs: 0 };

/** A Blitz view with the bomb on `holder` (null for none). */
function bombView(holder: number | null, explodesAt: number | null = 20_000): PlayerView {
  const { state } = createMatch({
    seed: 5,
    rules: resolveRules('classic', { seats: 3, twists: builtTwists() }),
  });
  const v = view(state, 0);
  return { ...v, bomb: holder === null ? null : { holder, fuseMs: 18_000, explodesAt } };
}

async function publish(partial: Partial<typeof initialMatchState>) {
  await act(async () => {
    matchStore.setState({ ...initialMatchState, ...partial }, true);
  });
}

function fakeRunner() {
  return { markBombWarned: jest.fn() } as unknown as MatchRunner & { markBombWarned: jest.Mock };
}

beforeEach(() => {
  matchStore.setState(initialMatchState, true);
  readerOn.mockReturnValue(false);
});
afterEach(() => jest.restoreAllMocks());

describe('the fuse readout (AC-11)', () => {
  it('shows digits at 5 s or less, never at 0', () => {
    expect(bombUrgent(5001)).toBe(false);
    expect(bombUrgent(5000)).toBe(true);
    expect(bombUrgent(1)).toBe(true);
    expect(bombUrgent(0)).toBe(false);
  });

  it('reads max(1, ceil(left / 1000)) while urgent, else none', () => {
    expect([5000, 4999, 4001, 4000, 1500, 1, 0, 5001, 18_000].map(bombDigit)).toEqual([
      5, 5, 5, 4, 2, 1, 0, 0, 0,
    ]);
  });

  it('says "1 second" and "N seconds"', () => {
    expect(secondsWords(1)).toBe('1 second');
    expect(secondsWords(18)).toBe('18 seconds');
  });
});

describe('the token (AC-10)', () => {
  it("sits on the holder's chip, with the holder in its label", async () => {
    await publish({ status: 'playing', view: bombView(1), clock: CLOCK });
    await render(
      <PlayerChip
        name="Volt"
        cardCount={5}
        active={false}
        bomb={{ explodesAt: 20_000, fuseMs: 18_000 }}
        testID="opponent-chip-1"
      />,
    );
    expect(screen.getByTestId('bomb-token-1', HIDDEN)).toBeTruthy();
    expect(screen.getByTestId('bomb-token', HIDDEN)).toBeTruthy();
    expect(screen.getByLabelText('Volt, 5 cards, holding the bomb')).toBeTruthy();
    // The digits mount only once a frame finds the fuse urgent (no frames run in Jest).
    expect(screen.queryByTestId('bomb-digits', HIDDEN)).toBeNull();
  });

  it('shows full and still during the lit beat, and nothing without the bomb', async () => {
    await publish({ status: 'playing', view: bombView(0, null), clock: CLOCK });
    await render(
      <PlayerChip
        name="You"
        cardCount={7}
        active
        bomb={{ explodesAt: null, fuseMs: 18_000 }}
        testID="player-chip-0"
      />,
    );
    expect(screen.getByTestId('bomb-token-0', HIDDEN)).toBeTruthy();
    expect(screen.queryByTestId('bomb-digits', HIDDEN)).toBeNull();

    await render(<PlayerChip name="Nova" cardCount={3} active={false} testID="opponent-chip-2" />);
    expect(screen.queryByTestId('bomb-token-2', HIDDEN)).toBeNull();
    expect(chipLabel('Nova', 3, false)).toBe('Nova, 3 cards');
  });
});

describe('your heat glow (AC-12)', () => {
  it('shows only while you hold the bomb, and goes when it leaves you or the match ends', async () => {
    await publish({ status: 'playing', view: bombView(0), clock: CLOCK });
    await render(<BombHeat runner={fakeRunner()} />);
    expect(screen.getByTestId('bomb-heat', HIDDEN)).toBeTruthy();

    await publish({ status: 'playing', view: bombView(1), clock: CLOCK });
    expect(screen.queryByTestId('bomb-heat', HIDDEN)).toBeNull();
    await publish({ status: 'playing', view: bombView(null), clock: CLOCK });
    expect(screen.queryByTestId('bomb-heat', HIDDEN)).toBeNull();
    await publish({ status: 'over', view: bombView(0), clock: CLOCK });
    expect(screen.queryByTestId('bomb-heat', HIDDEN)).toBeNull();
  });
});

describe('the 5 second warning (AC-13)', () => {
  it('is said once per hold, only with a screen reader on, and marks the hold warned', () => {
    const say = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockImplementation(() => undefined);
    const runner = fakeRunner();

    matchStore.setState({ view: bombView(0), bombWarned: false });
    warnOnce(runner);
    expect(runner.markBombWarned).toHaveBeenCalledTimes(1);
    expect(say).not.toHaveBeenCalled();

    readerOn.mockReturnValue(true);
    warnOnce(runner);
    expect(say).toHaveBeenCalledWith(names.bomb.warning, { queue: true, priority: 'low' });

    // Already said this hold, or not your bomb: nothing.
    say.mockClear();
    runner.markBombWarned.mockClear();
    matchStore.setState({ bombWarned: true });
    warnOnce(runner);
    matchStore.setState({ view: bombView(1), bombWarned: false });
    warnOnce(runner);
    expect(say).not.toHaveBeenCalled();
    expect(runner.markBombWarned).not.toHaveBeenCalled();
  });
});

describe('lit and pass moments, and the blast (AC-13, AC-14)', () => {
  const batch = (events: FilteredEvent[]) => ({ events, durations: events.map(() => 100) });
  const seatNames = ['You', 'Volt', 'Nova'];
  const draws = (seat: number, n: number): FilteredEvent[] =>
    Array.from({ length: n }, () => ({
      type: 'cardDrawn',
      at: 9,
      seat,
      card: null,
      reason: 'bomb',
    }));

  it('pops "Bomb lit!" at the receiver, or "Bomb on you!" when it is you', () => {
    const rival = calloutsFor(batch([{ type: 'bombLit', at: 1, holder: 2, fuseMs: 18_000 }]));
    expect(rival.map((c) => [c.kind, c.text, c.seat])).toEqual([['bombLit', 'Bomb lit!', 2]]);
    const you = calloutsFor(batch([{ type: 'bombLit', at: 1, holder: 0, fuseMs: 18_000 }]));
    expect(you.map((c) => [c.kind, c.text, c.seat])).toEqual([['bombLit', 'Bomb on you!', 0]]);
  });

  it('pops "Bomb on you!" for a pass to you only', () => {
    const toYou = calloutsFor(batch([{ type: 'bombPassed', at: 1, from: 1, to: 0 }]));
    expect(toYou.map((c) => [c.kind, c.text, c.seat])).toEqual([['bombOnYou', 'Bomb on you!', 0]]);
    expect(calloutsFor(batch([{ type: 'bombPassed', at: 1, from: 1, to: 2 }]))).toEqual([]);
    expect(calloutsFor(batch([{ type: 'bombPassed', at: 1, from: 0, to: 1 }]))).toEqual([]);
  });

  it('pops "BOOM! +n" at the holder with the cards the blast drew', () => {
    const full = batch([{ type: 'bombExploded', at: 9, holder: 1 }, ...draws(1, 4)]);
    expect(calloutsFor(full).map((c) => [c.kind, c.text, c.seat])).toEqual([
      ['boom', 'BOOM! +4', 1],
    ]);
    // Both piles short: only 2 arrive.
    const short = batch([{ type: 'bombExploded', at: 9, holder: 0 }, ...draws(0, 2)]);
    expect(blastDraws(short.events, 0)).toBe(2);
    expect(calloutsFor(short)[0]?.text).toBe('BOOM! +2');
  });

  it('speaks each light, each pass to or from you, and each blast, politely', () => {
    const lines = (events: FilteredEvent[], left = 7300) =>
      bombLines(batch(events), seatNames, left).map((l) => l.text);
    expect(lines([{ type: 'bombLit', at: 1, holder: 0, fuseMs: 17_600 }])).toEqual([
      'Bomb lit on you, 18 seconds',
    ]);
    expect(lines([{ type: 'bombLit', at: 1, holder: 1, fuseMs: 17_600 }])).toEqual([
      'Bomb lit on Volt',
    ]);
    expect(lines([{ type: 'bombPassed', at: 1, from: 2, to: 0 }])).toEqual([
      'Bomb on you, 8 seconds',
    ]);
    expect(lines([{ type: 'bombPassed', at: 1, from: 2, to: 0 }], 900)).toEqual([
      'Bomb on you, 1 second',
    ]);
    expect(lines([{ type: 'bombPassed', at: 1, from: 0, to: 2 }])).toEqual(['Bomb passed to Nova']);
    // A pass between two rivals is not announced.
    expect(lines([{ type: 'bombPassed', at: 1, from: 1, to: 2 }])).toEqual([]);
    expect(lines([{ type: 'bombExploded', at: 9, holder: 0 }, ...draws(0, 4)])).toEqual([
      'Boom, you drew 4',
    ]);
    expect(lines([{ type: 'bombExploded', at: 9, holder: 2 }, ...draws(2, 3)])).toEqual([
      "Nova's bomb blew, drew 3",
    ]);
  });

  it('times each line at its event in the batch', () => {
    const out = bombLines(
      batch([
        { type: 'turnStarted', at: 1, seat: 1, turnCount: 3 },
        { type: 'bombPassed', at: 1, from: 0, to: 1 },
      ]),
      seatNames,
      0,
    );
    expect(out).toEqual([{ delayMs: 100, text: 'Bomb passed to Volt' }]);
  });
});

describe('a blast on you keeps aim mode open (AC-7)', () => {
  it('cards only arriving close nothing; a card leaving cancels aim', async () => {
    const v = bombView(0);
    await publish({ status: 'playing', view: v });
    await renderHook(() => useAimGuard());
    await act(async () => aimStore.setState({ power: 'wildfire', cards: [] }));

    await act(async () => matchStore.setState({ view: { ...v, hand: [...v.hand, 100, 101] } }));
    expect(aimStore.getState().power).toBe('wildfire');

    await act(async () => matchStore.setState({ view: { ...v, hand: v.hand.slice(1) } }));
    expect(aimStore.getState().power).toBeNull();
  });
});

describe('the result line (AC-15)', () => {
  const summary = (blasts: number | null): ResultSummary => ({
    rows: [{ seat: 0, name: 'You', place: 1, cardsLeft: 0 }],
    you: { cardsPlayed: 5, stacksPassed: 0, blitzMisses: 0 },
    longestChain: blasts === null ? null : 1,
    powersFired: blasts === null ? null : 0,
    slams: blasts === null ? null : 0,
    timeouts: blasts === null ? null : 0,
    blasts,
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
  ] as const)('blasts %p shows the line: %p', async (blasts, shown) => {
    await publish({ status: 'over', overlay: 'result', result: summary(blasts) });
    await render(<ResultPanel onRematch={jest.fn()} onHome={jest.fn()} />);
    expect(screen.queryByTestId('result-blasts') !== null).toBe(shown);
    if (shown) expect(screen.getByLabelText(`${names.bomb.blasts}: 2`)).toBeTruthy();
  });
});
