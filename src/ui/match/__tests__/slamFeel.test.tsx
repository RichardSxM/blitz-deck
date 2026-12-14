// Spec 0009 AC-12 to AC-14, AC-17: the slam callouts ("SLAM!", "Skipped", "Slammed!"), the
// window ring's drain math (frozen on pause, offset applied), the timeline's slam snap, and the
// result panel's "Slams" line.
import { act, render, screen } from '@testing-library/react-native';

import type { FilteredEvent } from '@/match/events';
import { activeLeft, fractionLeft } from '@/render/activeClock';
import { PILES } from '@/render/table/layout';
import { createTimeline } from '@/render/table/timeline';
import { matchStore, type MatchClock, type ResultSummary } from '@/stores/matchStore';
import { slamFx, slamWords } from '@/ui/theme';

import { calloutsFor } from '../Callouts';
import { ResultPanel } from '../ResultPanel';

jest.mock('@shopify/react-native-skia', () => ({}));

const batch = (events: FilteredEvent[], durations: number[]) => ({ events, durations });

describe('slam callouts (AC-13, AC-15)', () => {
  it('a winning slam flashes Skipped at each seat it jumped over, then SLAM! at the slammer', () => {
    const out = calloutsFor(
      batch(
        [
          { type: 'slamWindowClosed', at: 1300, winner: 3 },
          { type: 'turnSkipped', at: 1300, seat: 1 },
          { type: 'turnSkipped', at: 1300, seat: 2 },
          { type: 'slamWon', at: 1300, seat: 3, card: 9 },
          { type: 'turnSkipped', at: 1300, seat: 0 },
        ],
        [0, 300, 300, 600, 300],
      ),
    );
    expect(out.map((c) => [c.kind, c.seat, c.delayMs])).toEqual([
      ['skipped', 1, 0],
      ['skipped', 2, 300],
      ['slam', 3, 600],
      // A slammed Block's own skip is still a Block.
      ['block', null, 1200],
    ]);
    expect(out[2]?.text).toBe(slamWords.slam);
  });

  it('your dropped held move says Slammed!, a rival one says nothing', () => {
    expect(
      calloutsFor(batch([{ type: 'heldMoveRejected', at: 1, seat: 0 }], [300])).map((c) => [
        c.kind,
        c.text,
      ]),
    ).toEqual([['slammed', slamWords.slammed]]);
    expect(calloutsFor(batch([{ type: 'heldMoveRejected', at: 1, seat: 2 }], [300]))).toEqual([]);
  });
});

describe('the window ring drain (AC-12; shared helper, spec 0010 AC-9)', () => {
  const clock: MatchClock = { originMs: 1000, pausedTotalMs: 500, pausedAtMs: null, offsetMs: 40 };
  // The slam ring reads the window from opensAt 1000 to closesAt 2200.
  const ringLeft = (uiNowMs: number, c: MatchClock) => fractionLeft(c, uiNowMs, 2200, 1200);

  it('runs from 1 at opensAt to 0 at closesAt, on UI thread time plus the offset', () => {
    // UI 2460 + offset 40 = wall 2500 → active 2500 − 1000 − 500 = 1000 = opensAt.
    expect(ringLeft(2460, clock)).toBe(1);
    expect(ringLeft(2460 + 600, clock)).toBeCloseTo(0.5);
    expect(ringLeft(2460 + 5000, clock)).toBe(0);
    expect(activeLeft(clock, 2460 + 600, 2200)).toBe(600);
    expect(activeLeft(clock, 2460 + 5000, 2200)).toBe(0);
  });

  it('freezes at the pause', () => {
    const paused = { ...clock, pausedAtMs: 2500 + 300 };
    expect(ringLeft(9_999_999, paused)).toBeCloseTo(0.75);
    expect(activeLeft(paused, 9_999_999, 2200)).toBe(900);
  });
});

describe('the slam snap (AC-13)', () => {
  it('flies the slammed card from a rival to the pile in snapMs, then lands it on top', () => {
    let now = 0;
    const timers: { at: number; fn: () => void }[] = [];
    const tl = createTimeline({
      now: () => now,
      setTimer: (fn, ms) => timers.push({ at: now + ms, fn }),
      clearTimer: () => {},
    });
    const v = {
      seats: [{ handCount: 5 }, { handCount: 4 }, { handCount: 3 }, { handCount: 6 }],
      hand: [],
      topCard: 9,
      activeColor: 'a',
    } as never;
    tl.ingest({
      id: 1,
      generation: 0,
      startAt: 1300,
      events: [{ type: 'slamWon', at: 1300, seat: 2, card: 9 }],
      durations: [600],
      view: v,
      immediate: true,
    });
    const [flight] = tl.store.get().flights;
    expect(flight).toMatchObject({ cardId: 9, to: PILES.discard, startMs: 0 });
    expect((flight?.endMs ?? 0) - (flight?.startMs ?? 0)).toBe(slamFx.snapMs);
    now = 1000;
    for (const t of timers.sort((a, b) => a.at - b.at)) t.fn();
    expect(tl.store.get().shown.topCard).toBe(9);
  });
});

describe('result line (AC-17)', () => {
  const base: ResultSummary = {
    rows: [{ seat: 0, name: 'You', place: 1, cardsLeft: 0 }],
    you: { cardsPlayed: 9, stacksPassed: 0, blitzMisses: 0 },
    longestChain: 2,
    powersFired: 1,
    slams: 3,
    timeouts: 0,
    blasts: 0,
    matchTimeMs: 60_000,
    turnCount: 20,
    reason: 'out',
    youWon: true,
    award: null,
    bonusClaimed: false,
  };

  it('shows Slams in Blitz and nothing in Classic', async () => {
    const noop = () => {};
    matchStore.setState({ overlay: 'result', result: base });
    await render(<ResultPanel onRematch={noop} onHome={noop} />);
    expect(screen.getByTestId('result-slams')).toBeTruthy();
    expect(screen.getByLabelText(`${slamWords.slams}: 3`)).toBeTruthy();
    await act(async () => {
      matchStore.setState({ result: { ...base, slams: null } });
    });
    expect(screen.queryByTestId('result-slams')).toBeNull();
  });
});
