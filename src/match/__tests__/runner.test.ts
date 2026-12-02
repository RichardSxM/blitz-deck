// The match runner (spec 0004, Critical test scenarios) on a manual clock: happy path and
// budgeted settles, bot determinism, held taps, BLITZ! grace, the pump under stalls, the
// winning play, pause, the rematch race and fairness.

import { apply, createMatch, legalPlays, resolveRules } from '@/engine';
import type { CardId, MatchState, Move, PlayerView } from '@/engine';

import { batchDurations, INPUT_GRACE_MS, RESULT_DELAY_MS, sumDurations } from '../budget';
import { filterEvents } from '../events';
import { makeHarness, playUntil, type Harness } from './support/harness';

const isOver = (h: Harness) => () => h.store.getState().status === 'over';

/** Replays the moves through the engine and checks each `settle` against the budget (AC-9). */
function replayChecked(seed: number, seats: 2 | 3 | 4, moves: readonly Move[]): MatchState {
  const created = createMatch({ seed, rules: resolveRules('classic', { seats }) });
  let state = created.state;
  let lastAt = 0;
  let lastBudget = sumDurations(batchDurations(filterEvents(created.events, 0)));
  for (const move of moves) {
    if (move.type === 'settle') expect(move.at).toBe(Math.max(state.now, lastAt + lastBudget));
    const result = apply(state, move);
    if (!result.ok) throw new Error(`replay rejected ${JSON.stringify(move)}: ${result.error}`);
    state = result.state;
    if (move.type === 'play' || move.type === 'draw' || move.type === 'keep') {
      lastAt = move.at;
      lastBudget = sumDurations(batchDurations(filterEvents(result.events, 0)));
    }
  }
  return state;
}

/** What would be playable once the turn settles. */
function playableOnceSettled(v: PlayerView): CardId[] {
  return legalPlays({ ...v, turn: { stage: 'choose', deadline: null } }).playable;
}

/**
 * The first seed whose deal hands seat 0 the first turn with a playable non Prism card and a
 * card that is not playable, so both held tap outcomes can be tested.
 */
function seedWhereYouStart(seats: 2 | 3 | 4): number {
  for (let seed = 1; seed < 2000; seed++) {
    const { state } = createMatch({ seed, rules: resolveRules('classic', { seats }) });
    if (state.current !== 0) continue;
    const h = makeHarness({ seats, seed });
    h.runner.start();
    const v = h.store.getState().view!;
    const playable = playableOnceSettled(v);
    const hasPlain = playable.some((id) => id < 96);
    const hasBad = v.hand.some((id) => !playable.includes(id));
    h.runner.dispose();
    if (hasPlain && hasBad) return seed;
  }
  throw new Error('no seed found');
}

describe('a full match', () => {
  const h = makeHarness({ seed: 42 });
  h.runner.start();
  playUntil(h, isOver(h));
  const replay = h.runner.replay()!;

  it('reaches over with a result summary and no error (AC-1, AC-13)', () => {
    const s = h.store.getState();
    expect(s.status).toBe('over');
    expect(h.reports).toHaveLength(0);
    expect(s.result).not.toBeNull();
    expect(s.result!.rows).toHaveLength(4);
    expect(s.result!.rows.map((r) => r.name).sort()).toEqual(['Nova', 'Pixel', 'Volt', 'You']);
    expect(s.result!.turnCount).toBeGreaterThan(1);
    expect(s.result!.matchTimeMs).toBeGreaterThan(0);
  });

  it('sends every settle at the budgeted time and replays exactly (AC-9)', () => {
    const final = replayChecked(42, 4, replay.moves);
    expect(final.phase).toBe('over');
    expect(final.now).toBe(h.store.getState().result!.matchTimeMs);
  });

  it('never sends a settle after the winning play (AC-9)', () => {
    const last = replay.moves[replay.moves.length - 1]!;
    expect(last.type).not.toBe('settle');
  });

  it('shows the result panel 1.5 s after matchOver, not before (AC-13)', () => {
    const h2 = makeHarness({ seed: 42 });
    h2.runner.start();
    playUntil(h2, isOver(h2));
    expect(h2.store.getState().overlay).not.toBe('result');
    const overAt = h2.store.getState().result!.matchTimeMs;
    const wallOver = overAt; // no pause, origin 0: active time equals wall time
    h2.sched.advance(Math.max(0, wallOver + RESULT_DELAY_MS - 1 - h2.sched.now));
    expect(h2.store.getState().overlay).not.toBe('result');
    h2.sched.advance(2);
    expect(h2.store.getState().overlay).toBe('result');
  });

  it('bots replay the same moves at the same times from the same seed (AC-11)', () => {
    const again = makeHarness({ seed: 42 });
    again.runner.start();
    playUntil(again, isOver(again));
    expect(again.runner.replay()!.moves).toEqual(replay.moves);
  });

  it('pausing after over does nothing (AC-12)', () => {
    h.runner.pause('button');
    expect(h.store.getState().status).toBe('over');
  });
});

describe('2 and 3 seats', () => {
  it.each([2, 3] as const)('plays %i seats to the end', (seats) => {
    const h = makeHarness({ seats, seed: 9 });
    h.runner.start();
    playUntil(h, isOver(h));
    expect(h.store.getState().status).toBe('over');
    expect(h.reports).toHaveLength(0);
    replayChecked(9, seats, h.runner.replay()!.moves);
  });
});

describe('the deal', () => {
  it('starts dealing, then plays once the deal settles within 2 s (AC-1)', () => {
    const h = makeHarness({ seed: 3 });
    h.runner.start();
    expect(h.store.getState().status).toBe('dealing');
    expect(h.batches[0]!.events.map((e) => e.type)).toContain('dealt');
    h.sched.advance(2000);
    expect(h.store.getState().status).toBe('playing');
    expect(h.runner.replay()!.moves[0]).toEqual({ type: 'settle', at: 1740 });
  });

  it('draws a seed when the route gave none, and ignores it on restart', () => {
    const h = makeHarness({}, { seeds: [77, 88] });
    h.runner.start();
    expect(h.runner.replay()!.seed).toBe(77);
    h.runner.restart();
    expect(h.runner.replay()!.seed).toBe(88);
    const fixed = makeHarness({ seed: 5 }, { seeds: [99] });
    fixed.runner.start();
    fixed.runner.restart();
    expect(fixed.runner.replay()!.seed).toBe(99);
  });
});

describe('held tap (AC-10)', () => {
  const seed = seedWhereYouStart(4);

  it('applies a tap made while your turn settles, at the settle time', () => {
    const h = makeHarness({ seed });
    h.runner.start();
    const v = h.store.getState().view!;
    expect(v.current).toBe(0);
    const card = playableOnceSettled(v).find((id) => id < 96)!;
    h.sched.advance(100);
    h.runner.tapCard(card, h.sched.now);
    expect(h.runner.replay()!.moves).toHaveLength(0);
    h.sched.advance(1700);
    const moves = h.runner.replay()!.moves;
    expect(moves[0]).toEqual({ type: 'settle', at: 1740 });
    expect(moves[1]).toMatchObject({ type: 'play', seat: 0, cards: [card], at: 1740 });
  });

  it('drops a held tap that is not legal at settle, with a shake', () => {
    const h = makeHarness({ seed });
    h.runner.start();
    const v = h.store.getState().view!;
    const bad = v.hand.find((id) => !playableOnceSettled(v).includes(id))!;
    h.runner.tapCard(bad, 100);
    h.sched.advance(1800);
    expect(h.shakes).toContain(bad);
    expect(h.runner.replay()!.moves).toEqual([{ type: 'settle', at: 1740 }]);
  });

  it('keeps only the newest tap, and a held draw draws at settle', () => {
    const h = makeHarness({ seed });
    h.runner.start();
    const v = h.store.getState().view!;
    h.runner.tapCard(v.hand[0]!, 100);
    h.runner.tapDraw(200);
    h.sched.advance(1800);
    expect(h.runner.replay()!.moves[1]).toMatchObject({ type: 'draw', seat: 0, at: 1740 });
  });

  it('shakes a Keep tapped while settling', () => {
    const h = makeHarness({ seed });
    h.runner.start();
    h.runner.keep(100);
    expect(h.shakes).toEqual(['draw']);
  });
});

/**
 * Plays unarmed until seat 0 has a timed BLITZ! window (from `fromSeed` on). With
 * `openAt`, the window must still be open at that offset past its deadline (no bot move
 * ticked it first), so the grace case is really exercised.
 */
function reachOpenWindow(openAt?: number): { h: Harness; deadline: number } {
  for (let seed = 1; seed <= 200; seed++) {
    const h = makeHarness({ seed });
    h.runner.start();
    const timed = () =>
      h.store.getState().view?.blitzDeadlines.find((w) => w.seat === 0 && w.deadline !== null);
    playUntil(h, () => Boolean(timed()) || isOver(h)(), { arm: false, call: false });
    const deadline = timed()?.deadline;
    if (deadline == null) continue;
    if (openAt === undefined) return { h, deadline };
    h.sched.advance(deadline + openAt - h.sched.now);
    if (h.store.getState().view!.blitzDeadlines.some((w) => w.seat === 0)) return { h, deadline };
  }
  throw new Error('no seed reached an open BLITZ! window');
}

describe('BLITZ! timing (AC-7, AC-16)', () => {
  it('applies a tap stamped before the deadline that arrives inside the grace', () => {
    const { h, deadline } = reachOpenWindow(50);
    h.runner.tapBlitz(deadline - 10);
    const moves = h.runner.replay()!.moves;
    expect(moves[moves.length - 1]).toEqual({ type: 'callBlitz', seat: 0, at: deadline - 10 });
    h.sched.advance(INPUT_GRACE_MS);
    const missed = h.batches.flatMap((b) => b.events).filter((e) => e.type === 'blitzMissed');
    expect(missed.some((e) => e.type === 'blitzMissed' && e.seat === 0)).toBe(false);
  });

  it('drops a tap that arrives after its tick ran, with a breadcrumb and no error', () => {
    const { h, deadline } = reachOpenWindow();
    h.sched.advance(deadline + INPUT_GRACE_MS + 20 - h.sched.now);
    const before = h.runner.replay()!.moves.length;
    h.runner.tapBlitz(deadline - 10);
    expect(h.runner.replay()!.moves).toHaveLength(before);
    expect(h.reports).toHaveLength(0);
    expect(h.crumbs.some((c) => c.message.includes('after its deadline'))).toBe(true);
    expect(h.store.getState().view!.hand.length).toBeGreaterThan(1);
  });

  it('arms on your turn with 2 cards, and the next play carries blitz: true', () => {
    for (let seed = 1; seed <= 80; seed++) {
      const h = makeHarness({ seed });
      h.runner.start();
      const ready = () => {
        const { view: v, hints } = h.store.getState();
        return (
          v?.current === 0 &&
          v.turn.stage === 'choose' &&
          v.hand.length === 2 &&
          (hints?.playable.length ?? 0) > 0
        );
      };
      playUntil(h, () => ready() || isOver(h)(), { arm: false, call: true });
      if (!ready()) continue;
      h.runner.tapBlitz(h.sched.now);
      expect(h.store.getState().blitzArmed).toBe(true);
      const card = h.store.getState().hints!.playable[0]!;
      h.runner.tapCard(card, h.sched.now);
      if (h.store.getState().overlay === 'colorPicker') h.runner.chooseColor('b', h.sched.now);
      const moves = h.runner.replay()!.moves;
      expect(moves[moves.length - 1]).toMatchObject({ type: 'play', blitz: true });
      expect(h.store.getState().blitzArmed).toBe(false);
      return;
    }
    throw new Error('no seed reached a 2 card turn');
  });
});

describe('pause (AC-12)', () => {
  it('freezes active time: no moves, taps ignored, the deadline unchanged, re-armed on resume', () => {
    const { h, deadline } = reachOpenWindow();
    const movesBefore = h.runner.replay()!.moves.length;
    h.runner.pause('appState');
    h.runner.pause('appState');
    expect(h.store.getState().status).toBe('paused');
    expect(h.store.getState().overlay).toBe('pause');
    h.sched.advance(10_000);
    h.runner.tapCard(h.store.getState().view!.hand[0]!, h.sched.now);
    h.runner.tapDraw(h.sched.now);
    expect(h.runner.replay()!.moves).toHaveLength(movesBefore);
    expect(h.shakes).toHaveLength(0);
    expect(h.store.getState().view!.blitzDeadlines.find((w) => w.seat === 0)!.deadline).toBe(
      deadline,
    );
    h.runner.resume();
    expect(h.store.getState().status).toBe('playing');
    expect(h.store.getState().overlay).toBe('none');
    h.sched.advance(deadline + 10_000 + INPUT_GRACE_MS + 1 - h.sched.now);
    const miss = h.batches
      .flatMap((b) => b.events)
      .find((e) => e.type === 'blitzMissed' && e.seat === 0);
    expect(miss?.at).toBe(deadline);
  });
});

describe('the pump under JS stalls (AC-9, AC-16)', () => {
  it('ticks due deadlines before a late move, so nothing is rejected', () => {
    for (const seed of [11, 12, 13]) {
      const h = makeHarness({ seed });
      h.runner.start();
      let steps = 0;
      playUntil(
        h,
        () => {
          steps += 1;
          if (steps % 25 === 0) h.sched.stall(2500);
          return isOver(h)();
        },
        { arm: false, call: false },
      );
      expect(h.reports).toHaveLength(0);
      expect(h.store.getState().status).toBe('over');
      replayChecked(seed, 4, h.runner.replay()!.moves);
    }
  });
});

describe('rematch race (AC-12, AC-13)', () => {
  it('ignores timers from the old session after restart', () => {
    const racy = makeHarness({ seed: 21 }, { seeds: [500] });
    racy.sched.ignoreClears = true;
    racy.runner.start();
    playUntil(racy, () => false, { maxMs: 5000 });
    racy.runner.restart();
    playUntil(racy, () => false, { maxMs: 20_000 });

    // Restart keeps the lineup drawn for the first session (spec 0005, AC-1).
    const lineup = racy.runner.replay()!.setup.lineup;
    const clean = makeHarness({ seed: 500, lineup });
    clean.runner.start();
    playUntil(clean, () => false, { maxMs: 20_000 });

    expect(racy.reports).toHaveLength(0);
    expect(racy.runner.replay()!.moves).toEqual(clean.runner.replay()!.moves);
  });

  it('does nothing after dispose', () => {
    const h = makeHarness({ seed: 4 });
    h.runner.start();
    h.runner.dispose();
    const before = h.batches.length;
    h.sched.advance(60_000);
    h.runner.tapDraw(h.sched.now);
    expect(h.batches).toHaveLength(before);
    expect(h.runner.replay()).toBeNull();
  });
});

describe('fairness (AC-15)', () => {
  it('only seat 0 cards reach the store and the batches', () => {
    const h = makeHarness({ seed: 8 }, { allowPeek: true });
    let checked = 0;
    h.runner.subscribe((batch) => {
      const hands = h.runner.peek()!;
      expect([...batch.view.hand].sort()).toEqual([...hands[0]!].sort());
      for (const e of batch.events) {
        if (e.type === 'cardDrawn' && e.seat !== 0) expect(e.card).toBeNull();
        if (e.type === 'cardDrawn' && e.seat === 0) expect(hands[0]).toContain(e.card);
      }
      checked += 1;
    });
    h.runner.start();
    playUntil(h, isOver(h));
    expect(checked).toBeGreaterThan(20);
  });

  it('the dev peek returns null in production', () => {
    const h = makeHarness({ seed: 8 }, { allowPeek: false });
    h.runner.start();
    expect(h.runner.peek()).toBeNull();
    h.runner.setPeek(true);
    expect(h.store.getState().peek).toBeNull();
  });

  it('the dev peek shows every hand in development', () => {
    const h = makeHarness({ seed: 8 }, { allowPeek: true });
    h.runner.start();
    h.runner.setPeek(true);
    expect(h.store.getState().peek).toHaveLength(4);
  });
});
