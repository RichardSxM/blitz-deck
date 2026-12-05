// Spec 0009 AC-5 to AC-7, AC-14 to AC-18: the runner's side of Slam-In. Taps on your twin
// become claims stamped from touch down (clamped to the floor), early taps wait for the window
// to open, late taps send nothing, a tick that leaves the turn waiting schedules its settle, and
// stale bot turn entries are dropped silently. Bots race too (AC-8); a window where you hold the
// twin has no bot slam in it, since only one twin exists.

import { slamTwin, type CardId, type Move } from '@/engine';

import { SLAM_FLOOR_MS } from '../budget';
import { makeHarness, type Harness } from './support/harness';

const LINEUP = ['volt', 'nova', 'pixel'] as const;
/** Seat 2 is Nova: the slowest thinker (800 to 1500 ms), so a claim near the floor wins. */
const NOVA_SEAT = 2;

/** Active match time to the harness wall clock (the offset is 0 in tests). */
function wallOf(h: Harness, active: number): number {
  const c = h.store.getState().clock;
  if (!c) throw new Error('no clock published');
  return active + c.originMs + c.pausedTotalMs;
}

function advanceTo(h: Harness, wall: number): void {
  if (wall > h.sched.now) h.sched.advance(wall - h.sched.now);
}

/** Your slam claims (bots may slam earlier in the match: only yours are under test). */
function slamMoves(h: Harness): Extract<Move, { type: 'slam' }>[] {
  return (h.runner.replay()?.moves ?? []).filter(
    (m): m is Extract<Move, { type: 'slam' }> => m.type === 'slam' && m.seat === 0,
  );
}

/**
 * Plays your turns with any card but your twin, until a window you hold the twin for opens and
 * `want` accepts it. Returns with the clock within 10 ms of the window opening.
 */
function untilTwinWindow(
  h: Harness,
  want: (current: number) => boolean = () => true,
  maxMs = 30 * 60_000,
): { twin: CardId; opensAt: number; closesAt: number } {
  const end = h.sched.now + maxMs;
  let seen = -1;
  while (h.sched.now < end) {
    h.sched.advance(10);
    const { slam, view: v, hints } = h.store.getState();
    if (!v || !hints || v.phase === 'over') break;
    if (slam?.open && slam.opensAt !== seen) {
      seen = slam.opensAt;
      if (slam.twin !== null && slam.mine === 'none' && want(v.current)) {
        return { twin: slam.twin, opensAt: slam.opensAt, closesAt: slam.closesAt };
      }
    }
    // Your own turn, outside any window: play something that is not a twin, or draw, or keep.
    if (v.current !== 0 || v.slamWindow?.opensAt != null || v.heldMove !== null) continue;
    if (v.turn.stage === 'awaitingSettle') continue;
    const twin = slamTwin(v);
    const card = hints.playable.find((id) => id !== twin);
    if (h.store.getState().overlay === 'colorPicker') h.runner.chooseColor('a', h.sched.now);
    else if (card !== undefined) h.runner.tapCard(card, h.sched.now);
    else if (hints.canDraw) h.runner.tapDraw(h.sched.now);
    else if (hints.canKeep) h.runner.keep(h.sched.now);
  }
  throw new Error('no twin window found');
}

function blitz(seed = 5): Harness {
  const h = makeHarness({ mode: 'blitz', seed, lineup: [...LINEUP] });
  h.runner.start();
  return h;
}

/** `untilTwinWindow` over fresh seeded matches, until one has the window wanted. */
function twinWindowOnAnySeed(want: (current: number) => boolean = () => true) {
  for (let seed = 1; seed <= 40; seed++) {
    const h = blitz(seed);
    try {
      return { h, ...untilTwinWindow(h, want) };
    } catch {
      // This match ended without one; try the next seed.
    }
  }
  throw new Error('no seed gave the window wanted');
}

describe('slam routing (AC-6)', () => {
  it('a tap on your twin sends a slam stamped from touch down, and a win shows your time', () => {
    const { h, twin, opensAt, closesAt } = twinWindowOnAnySeed((cur) => cur === NOVA_SEAT);
    const touchDown = wallOf(h, opensAt) + 212;
    advanceTo(h, touchDown + 60);
    h.runner.tapCard(twin, touchDown);
    expect(slamMoves(h).at(-1)).toMatchObject({ seat: 0, card: twin, at: opensAt + 212 });
    expect(h.store.getState().slam?.mine).toBe('claimed');

    advanceTo(h, wallOf(h, closesAt) + 100);
    const cue = h.store.getState().slam;
    expect(cue).toMatchObject({ open: false, mine: 'won', reactMs: 212 });
    expect(h.store.getState().view?.hand).not.toContain(twin);
    const crumb = h.crumbs.filter((c) => c.message === 'slam').at(-1);
    expect(crumb?.data).toMatchObject({ opensAt, closesAt, at: opensAt + 212, outcome: 'won' });
    expect(Object.keys(crumb?.data ?? {}).sort()).toEqual(
      ['at', 'closesAt', 'lagMs', 'opensAt', 'outcome'].sort(),
    );
    expect(h.reports).toEqual([]);
  });

  it('the turn after a winning slam starts once the SLAM! budget has played (AC-7)', () => {
    const { h, twin, opensAt, closesAt } = twinWindowOnAnySeed((cur) => cur === NOVA_SEAT);
    advanceTo(h, wallOf(h, opensAt) + 200);
    h.runner.tapCard(twin, wallOf(h, opensAt) + 200);
    advanceTo(h, wallOf(h, closesAt) + 2500);
    const moves = h.runner.replay()?.moves ?? [];
    const i = moves.findIndex((m) => m.type === 'tick' && m.at === closesAt);
    expect(i).toBeGreaterThan(-1);
    const settle = moves.slice(i + 1).find((m) => m.type === 'settle');
    expect(settle?.at).toBeGreaterThanOrEqual(closesAt + 600);
    expect(h.reports).toEqual([]);
  });

  it('a tap while the card is still landing is held, then claimed at the floor', () => {
    const h = blitz();
    // Find a pending window you hold the twin for: the play landed, `settle` has not run.
    let twin: CardId | null = null;
    for (let t = 0; t < 30 * 60_000 && twin === null; t += 10) {
      h.sched.advance(10);
      const v = h.store.getState().view;
      if (v?.slamWindow && v.slamWindow.opensAt === null && v.current !== 0) twin = slamTwin(v);
      else if (v?.current === 0 && v.turn.stage === 'choose' && !v.slamWindow) {
        const card = h.store.getState().hints?.playable[0];
        if (card !== undefined) h.runner.tapCard(card, h.sched.now);
        else h.runner.tapDraw(h.sched.now);
      }
      if (h.store.getState().overlay === 'colorPicker') h.runner.chooseColor('b', h.sched.now);
    }
    if (twin === null) throw new Error('no pending twin window found');
    h.runner.tapCard(twin, h.sched.now);
    expect(slamMoves(h)).toEqual([]);
    h.sched.advance(800);
    const opensAt = h.store.getState().slam?.opensAt as number;
    expect(slamMoves(h).at(-1)).toMatchObject({ card: twin, at: opensAt + SLAM_FLOOR_MS });
  });

  it('clamps an early open window tap to the floor', () => {
    const { h, twin, opensAt } = twinWindowOnAnySeed();
    h.runner.tapCard(twin, wallOf(h, opensAt) + 5);
    expect(slamMoves(h).at(-1)?.at).toBe(opensAt + SLAM_FLOOR_MS);
  });

  it('as the next seat, a tap on your twin is a slam, never a play', () => {
    const { h, twin, opensAt } = twinWindowOnAnySeed((cur) => cur === 0);
    expect(h.store.getState().hints?.playable).toContain(twin);
    const meter = h.store.getState().view?.meter ?? 0;
    h.runner.tapCard(twin, wallOf(h, opensAt) + 300);
    expect(slamMoves(h).at(-1)).toMatchObject({ card: twin, at: opensAt + 300 });
    const plays = (h.runner.replay()?.moves ?? []).filter(
      (m) => m.type === 'play' && m.seat === 0 && m.cards.includes(twin),
    );
    expect(plays).toEqual([]);
    h.sched.advance(1500);
    expect(h.store.getState().slam?.mine).toBe('won');
    expect(h.store.getState().view?.meter).toBe(Math.min(5, meter + 1));
  });

  it('the accessibility Slam action sends the same claim, stamped on JS (AC-16)', () => {
    const { h, twin, opensAt } = twinWindowOnAnySeed();
    advanceTo(h, wallOf(h, opensAt) + 400);
    expect(h.store.getState().hints?.slammable).toBe(twin);
    h.runner.slam();
    expect(slamMoves(h).at(-1)).toMatchObject({ card: twin, at: opensAt + 400 });
    // With no twin it does nothing.
    h.runner.slam();
    expect(slamMoves(h)).toHaveLength(1);
  });
});

describe('close and late taps (AC-7, AC-14)', () => {
  it('a touch down just before the close counts', () => {
    const { h, twin, closesAt } = twinWindowOnAnySeed();
    const touchDown = wallOf(h, closesAt) - 100;
    advanceTo(h, touchDown + 50);
    h.runner.tapCard(twin, touchDown);
    expect(slamMoves(h).at(-1)?.at).toBe(closesAt - 100);
  });

  it('a touch down at the close, or a tap on the twin after it, sends nothing: Too slow', () => {
    const { h, twin, closesAt, opensAt } = twinWindowOnAnySeed();
    // Inside the 80 ms grace: the window is still in the state, but the touch came too late.
    advanceTo(h, wallOf(h, closesAt) + 40);
    h.runner.tapCard(twin, wallOf(h, closesAt));
    expect(slamMoves(h)).toEqual([]);
    expect(h.store.getState().slam?.mine).toBe('late');
    const crumb = h.crumbs.filter((c) => c.message === 'slam').at(-1);
    expect(crumb?.data).toMatchObject({ opensAt, closesAt, outcome: 'late' });
    // After the close tick, a tap on the old twin within 900 ms is late too, and sends nothing.
    advanceTo(h, wallOf(h, closesAt) + 300);
    const before = h.runner.replay()?.moves.length;
    h.runner.tapCard(twin, wallOf(h, closesAt) - 500);
    expect(h.runner.replay()?.moves.length).toBe(before);
    expect(h.shakes).not.toContain(twin);
  });

  it('a touch that began before a pause and ended after resume sends nothing (AC-5)', () => {
    const { h, twin, opensAt } = twinWindowOnAnySeed();
    const touchDown = wallOf(h, opensAt) + 200;
    advanceTo(h, touchDown + 20);
    h.runner.pause('button');
    h.sched.advance(3000);
    h.runner.resume();
    h.runner.tapCard(twin, touchDown);
    expect(slamMoves(h)).toEqual([]);
  });

  it('your claim loses to the next seat held move made earlier: Too slow, and the breadcrumb says so', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const h = blitz(seed);
      for (;;) {
        let found;
        try {
          found = untilTwinWindow(h, (cur) => cur !== 0 && cur !== NOVA_SEAT);
        } catch {
          break;
        }
        const { twin, opensAt, closesAt } = found;
        advanceTo(h, wallOf(h, closesAt) - 20);
        const heldEarlier = h.batches.some((b) =>
          b.events.some((e) => e.type === 'moveHeld' && e.at >= opensAt && e.at < closesAt - 20),
        );
        h.runner.tapCard(twin, h.sched.now);
        advanceTo(h, wallOf(h, closesAt) + 200);
        if (!heldEarlier) continue;
        expect(h.store.getState().slam?.mine).toBe('late');
        expect(h.store.getState().view?.hand).toContain(twin);
        const crumb = h.crumbs.filter((c) => c.message === 'slam').at(-1);
        expect(crumb?.data).toMatchObject({ outcome: 'heldBeatYou' });
        expect(h.reports).toEqual([]);
        return;
      }
    }
    throw new Error('no window where a held move beat the claim');
  });
});

describe('the slam cue in the store (AC-12, AC-15)', () => {
  it('opens with your twin, and closes with no outcome when you let it pass', () => {
    const { h, twin, opensAt, closesAt } = twinWindowOnAnySeed();
    expect(h.store.getState().slam).toMatchObject({
      twin,
      opensAt,
      closesAt,
      open: true,
      mine: 'none',
    });
    advanceTo(h, wallOf(h, closesAt) + 100);
    expect(h.store.getState().slam).toMatchObject({ open: false, mine: 'none' });
  });

  it('your move during a window is held, shows as queued, and applies at the close', () => {
    const h = blitz();
    let found = false;
    for (let t = 0; t < 30 * 60_000 && !found; t += 10) {
      h.sched.advance(10);
      const { view: v, hints, overlay } = h.store.getState();
      if (!v || !hints || v.phase === 'over') break;
      if (overlay === 'colorPicker') h.runner.chooseColor('a', h.sched.now);
      if (v.current !== 0 || v.turn.stage !== 'choose' || v.heldMove) continue;
      const card = hints.playable.find((id) => id !== slamTwin(v));
      if (v.slamWindow?.opensAt != null && card !== undefined && !hints.slammable) {
        h.runner.tapCard(card, h.sched.now);
        if (h.store.getState().view?.heldMove) {
          expect(h.store.getState().held).toEqual({ kind: 'card', cardId: card });
          h.sched.advance(1300);
          expect(h.store.getState().held).toBeNull();
          found = true;
        }
      } else if (v.slamWindow === null && card !== undefined) {
        h.runner.tapCard(card, h.sched.now);
      } else if (v.slamWindow === null && hints.canDraw) {
        h.runner.tapDraw(h.sched.now);
      }
    }
    expect(found).toBe(true);
    expect(h.reports).toEqual([]);
  });
});

describe('result line (AC-17)', () => {
  it('Blitz reports your slams; Classic has no line', () => {
    const { h } = twinWindowOnAnySeed();
    const { twin, opensAt } = h.store.getState().slam as { twin: CardId; opensAt: number };
    h.runner.tapCard(twin, wallOf(h, opensAt) + 200);
    for (let t = 0; t < 60 * 60_000 && h.store.getState().view?.phase !== 'over'; t += 100) {
      h.sched.advance(100);
      const { view: v, hints, overlay } = h.store.getState();
      if (!v || !hints || v.current !== 0 || v.turn.stage !== 'choose' || v.heldMove) continue;
      if (overlay === 'colorPicker') h.runner.chooseColor('a', h.sched.now);
      else if (hints.playable[0] !== undefined) h.runner.tapCard(hints.playable[0], h.sched.now);
      else h.runner.tapDraw(h.sched.now);
    }
    const result = h.store.getState().result;
    expect(typeof result?.slams).toBe('number');
    expect(h.reports).toEqual([]);

    const c = makeHarness({ mode: 'classic', seed: 5 });
    c.runner.start();
    for (let t = 0; t < 60 * 60_000 && c.store.getState().view?.phase !== 'over'; t += 100) {
      c.sched.advance(100);
      const { view: v, hints, overlay } = c.store.getState();
      if (!v || !hints || v.current !== 0 || v.turn.stage !== 'choose') continue;
      if (overlay === 'colorPicker') c.runner.chooseColor('a', c.sched.now);
      else if (hints.playable[0] !== undefined) c.runner.tapCard(hints.playable[0], c.sched.now);
      else c.runner.tapDraw(c.sched.now);
    }
    expect(c.store.getState().result?.slams).toBeNull();
  });
});
