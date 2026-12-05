// Hot Potato Bomb in the runner (spec 0011 AC-6, AC-8, AC-9, AC-13, AC-15): the budget entries,
// the blast beside play (no settle scheduled or moved), the relaxed fuse, pause, the "warned"
// flag for your hold, an armed BLITZ! surviving a blast on you, and the Blasts result line.
// Blitz tables where you never act unless a test says so: your timeouts keep the bomb, so a
// rival's bomb reaches you and blows.

import type { EngineEvent, PlayerView, TurnStage } from '@/engine';

import {
  BOMB_DIGITS_MS,
  BUDGET,
  INPUT_GRACE_MS,
  RELAXED_FUSE_MAX_MS,
  RELAXED_FUSE_MIN_MS,
} from '../budget';
import { rulesFor, warnedFor, type MatchSetup } from '../runner';
import { makeHarness, type Harness } from './support/harness';

const MAX_MS = 40 * 60_000;

function start(setup: Partial<MatchSetup>, opts: Parameters<typeof makeHarness>[1] = {}): Harness {
  const h = makeHarness({ mode: 'blitz', seats: 2, ...setup }, opts);
  h.runner.start();
  return h;
}

const events = (h: Harness): EngineEvent[] => h.batches.flatMap((b) => b.events) as EngineEvent[];
const blasts = (h: Harness) => events(h).filter((e) => e.type === 'bombExploded');

/** Advances in `step` ms until `done` or the match ends. */
function advanceUntil(h: Harness, done: () => boolean, step = 10): boolean {
  const end = h.sched.now + MAX_MS;
  while (h.sched.now < end && h.store.getState().status !== 'over') {
    if (done()) return true;
    h.sched.advance(step);
  }
  return done();
}

describe('budget entries (spec 0011 AC-6)', () => {
  it('the lit beat is 500; a pass and a blast add no beat', () => {
    expect(BUDGET.bombLit).toBe(500);
    expect(BUDGET.bombPassed).toBe(0);
    expect(BUDGET.bombExploded).toBe(0);
    expect(BOMB_DIGITS_MS).toBe(5000);
  });
});

interface BlastSeen {
  at: number;
  stageBefore: TurnStage | undefined;
  immediate: boolean;
  /** The settle the runner had scheduled when the blast landed, from the batch that set it. */
  settleDue: number | null;
}

/**
 * Plays idle Blitz matches and records every blast: the stage it landed in, and the settle the
 * runner was waiting on then (from the last batch that moved the turn into `awaitingSettle`).
 */
function watchBlasts(seed: number, seats: 2 | 3 | 4) {
  const h = start({ seats, seed });
  let stageBefore: TurnStage | undefined;
  let settleDue: number | null = null;
  const seen: BlastSeen[] = [];
  h.store.subscribe((_, prev) => {
    stageBefore = prev.view?.turn.stage;
  });
  h.runner.subscribe((b) => {
    const total = b.durations.reduce((a, d) => a + d, 0);
    if (b.events.some((e) => e.type === 'bombExploded')) {
      seen.push({ at: b.startAt, stageBefore, immediate: b.immediate, settleDue });
    }
    const after = b.view.turn.stage;
    if (stageBefore !== 'awaitingSettle' && after === 'awaitingSettle') {
      settleDue = Math.max(b.view.now, b.startAt + total);
    } else if (after !== 'awaitingSettle') settleDue = null;
  });
  advanceUntil(h, () => false, 500);
  return { h, seen };
}

describe('the blast beside play (spec 0011 AC-6)', () => {
  it('publishes at once and never schedules or moves a settle', () => {
    let inChoose = 0;
    let whileSettling = 0;
    for (let seed = 1; seed <= 12 && (inChoose === 0 || whileSettling === 0); seed++) {
      const { h, seen } = watchBlasts(seed, 4);
      const moves = h.runner.replay()?.moves ?? [];
      for (const blast of seen) {
        expect(blast.immediate).toBe(true);
        const tick = moves.findIndex((m) => m.type === 'tick' && m.at === blast.at);
        const nextSettle = moves.slice(tick + 1).find((m) => m.type === 'settle');
        if (blast.stageBefore === 'awaitingSettle') {
          // The settle already scheduled keeps its time.
          whileSettling += 1;
          expect(blast.settleDue).not.toBeNull();
          expect(nextSettle?.at).toBe(blast.settleDue);
        } else {
          // Nothing waits on a settle: the blast adds none (the next comes from a later move).
          inChoose += 1;
          expect(moves[tick + 1]?.type).not.toBe('settle');
        }
      }
      expect(h.reports).toEqual([]);
    }
    expect(inChoose).toBeGreaterThan(0);
    expect(whileSettling).toBeGreaterThan(0);
  });
});

describe('pause (spec 0011 AC-9)', () => {
  it('freezes the fuse in active time: 4 s left before a 10 s pause, the blast 4 s after resume', () => {
    // Active time equals wall time until the first pause (the session started at 0).
    const burning = (x: Harness) => {
      const bomb = x.store.getState().view?.bomb;
      return bomb?.explodesAt != null && bomb.explodesAt - x.sched.now > 4000;
    };
    let checked = 0;
    for (let seed = 1; seed <= 20 && checked === 0; seed++) {
      const h = start({ seats: 4, seed });
      if (!advanceUntil(h, () => burning(h))) continue;
      const explodesAt = h.store.getState().view?.bomb?.explodesAt ?? 0;
      h.sched.advance(explodesAt - 4000 - h.sched.now);
      const before = blasts(h).length;

      h.runner.pause('button');
      h.sched.advance(10_000);
      expect(blasts(h)).toHaveLength(before);
      expect(h.store.getState().view?.bomb?.explodesAt).toBe(explodesAt);

      h.runner.resume();
      const resumedAt = h.sched.now;
      h.sched.advance(3999);
      expect(blasts(h)).toHaveLength(before);
      h.sched.advance(1 + INPUT_GRACE_MS);
      // A holder who goes out first ends the match with no blast: try the next seed.
      if (h.store.getState().status === 'over' && blasts(h).length === before) continue;
      const blast = blasts(h)[before];
      expect(blast?.at).toBe(explodesAt);
      expect(h.sched.now).toBe(resumedAt + 4000 + INPUT_GRACE_MS);
      checked += 1;
    }
    expect(checked).toBe(1);
  });
});

describe('the relaxed fuse (spec 0011 AC-8)', () => {
  it('a screen reader on at session start relaxes the fuse with the clock, in the replay too', () => {
    const h = start({ seed: 11 }, { screenReaderOn: () => true });
    const rules = h.store.getState().view?.rules;
    expect(rules?.fuseMinMs).toBe(RELAXED_FUSE_MIN_MS);
    expect(rules?.fuseMaxMs).toBe(RELAXED_FUSE_MAX_MS);
    const replay = h.runner.replay();
    expect(replay && rulesFor(replay.setup)).toEqual(rules);

    const lit = (): boolean => events(h).some((e) => e.type === 'bombLit');
    expect(advanceUntil(h, lit, 100)).toBe(true);
    const light = events(h).find((e) => e.type === 'bombLit');
    const fuse = light?.type === 'bombLit' ? light.fuseMs : 0;
    expect(fuse).toBeGreaterThanOrEqual(RELAXED_FUSE_MIN_MS);
    expect(fuse).toBeLessThanOrEqual(RELAXED_FUSE_MAX_MS);
  });

  it('leaves Blitz without a screen reader, and Classic, on the default fuse', () => {
    const blitz = start({ seed: 11 });
    expect(blitz.store.getState().view?.rules.fuseMinMs).toBe(15_000);
    expect(blitz.store.getState().view?.rules.fuseMaxMs).toBe(25_000);
    const classic = makeHarness(
      { mode: 'classic', seats: 2, seed: 11 },
      { screenReaderOn: () => true },
    );
    classic.runner.start();
    expect(classic.store.getState().view?.rules.fuseMinMs).toBe(15_000);
    expect(classic.store.getState().view?.rules.twists.bomb).toBe(false);
  });
});

describe('the 5 second warning flag (spec 0011 AC-13)', () => {
  const view = (bomb: PlayerView['bomb']) => ({ bomb }) as PlayerView;
  const lit = { holder: 0, fuseMs: 18_000, explodesAt: null };

  it('a hold that starts at 5 s or less spends the warning at once', () => {
    const none = { view: view(null), bombWarned: false };
    // A light on you: the whole fuse is left.
    expect(warnedFor(none, view(lit), 100, false)).toBe(false);
    // A pass to you, measured from the batch's time.
    const burning = { ...lit, explodesAt: 20_000 };
    expect(warnedFor(none, view(burning), 20_000 - BOMB_DIGITS_MS - 1, false)).toBe(false);
    expect(warnedFor(none, view(burning), 20_000 - BOMB_DIGITS_MS, false)).toBe(true);
    // Still yours: the flag carries over. Not yours, or over: false.
    const held = { view: view(burning), bombWarned: true };
    expect(warnedFor(held, view(burning), 1000, false)).toBe(true);
    expect(warnedFor(held, view({ ...burning, holder: 1 }), 1000, false)).toBe(false);
    expect(warnedFor(held, view(burning), 1000, true)).toBe(false);
    expect(warnedFor(held, view(null), 1000, false)).toBe(false);
  });

  it('is false at a long hold, set by the warning, cleared when the bomb leaves you', () => {
    let checkedLong = 0;
    for (let seed = 1; seed <= 30 && checkedLong === 0; seed++) {
      const h = start({ seats: 3, seed });
      // Every time a hold of yours starts, the flag says whether the warning is already spent.
      const unwatch = h.store.subscribe((state, prev) => {
        const bomb = state.view?.bomb;
        const fresh =
          bomb?.holder === 0 && prev.view?.bomb?.holder !== 0 && state.status !== 'over';
        if (!fresh || !state.view) return;
        const left = bomb.explodesAt === null ? bomb.fuseMs : bomb.explodesAt - state.view.now;
        expect(state.bombWarned).toBe(left <= BOMB_DIGITS_MS);
        if (left > BOMB_DIGITS_MS) checkedLong += 1;
      });
      const holding = () => h.store.getState().view?.bomb?.holder === 0;
      if (checkedLong === 0 && advanceUntil(h, holding) && !h.store.getState().bombWarned) {
        h.runner.markBombWarned();
        expect(h.store.getState().bombWarned).toBe(true);
        advanceUntil(h, () => !holding());
        expect(h.store.getState().bombWarned).toBe(false);
        // Ignored while you do not hold it.
        h.runner.markBombWarned();
        expect(h.store.getState().bombWarned).toBe(holding());
      }
      advanceUntil(h, () => false, 500);
      unwatch();
    }
    expect(checkedLong).toBeGreaterThan(0);
  });
});

describe('a blast on you closes nothing (spec 0011 AC-7)', () => {
  it('an armed BLITZ! and an open color picker stay as they were while the bomb draws into your hand', () => {
    let found = false;
    for (let seed = 1; seed <= 40 && !found; seed++) {
      const h = start({ seed });
      // Your choose turn, holding a bomb that blows before your deadline, with a card to play.
      const ready = () => {
        const { view: v, hints } = h.store.getState();
        const at = v?.bomb?.explodesAt;
        return (
          v?.bomb?.holder === 0 &&
          at != null &&
          v.current === 0 &&
          v.turn.stage === 'choose' &&
          v.turn.deadline !== null &&
          at < v.turn.deadline &&
          v.slamWindow === null &&
          (hints?.playable.length ?? 0) > 0
        );
      };
      if (!advanceUntil(h, ready, 5)) continue;
      found = true;
      const hand = h.store.getState().view?.hand.length ?? 0;
      // The picker as a tap on a playable Prism leaves it (the runner checks only playability).
      const pending = h.store.getState().hints?.playable[0] ?? null;
      h.store.setState({ blitzArmed: true, overlay: 'colorPicker', pendingPrism: pending });
      const explodesAt = h.store.getState().view?.bomb?.explodesAt ?? 0;
      h.sched.advance(explodesAt + INPUT_GRACE_MS - h.sched.now);
      const state = h.store.getState();
      expect(blasts(h).some((e) => e.holder === 0 && e.at === explodesAt)).toBe(true);
      expect(state.view?.hand.length).toBeGreaterThan(hand);
      expect(state.view?.current).toBe(0);
      expect(state.blitzArmed).toBe(true);
      expect(state.overlay).toBe('colorPicker');
      expect(state.pendingPrism).toBe(pending);
    }
    expect(found).toBe(true);
  });
});

describe('the result line (spec 0011 AC-15)', () => {
  it('Blitz counts your blasts; Classic has none', () => {
    let seen = 0;
    for (let seed = 1; seed <= 10 && seen === 0; seed++) {
      const h = start({ seed });
      advanceUntil(h, () => false, 500);
      const result = h.store.getState().result;
      const mine = blasts(h).filter((e) => e.holder === 0).length;
      expect(result?.blasts).toBe(mine);
      seen = mine;
    }
    expect(seen).toBeGreaterThan(0);

    const classic = start({ mode: 'classic', seed: 11 });
    advanceUntil(classic, () => false, 500);
    expect(classic.store.getState().result?.blasts).toBeNull();
  });
});
