// Spec 0007: the runner in Blitz. Rules per mode (AC-3), the chain map on each of your `choose`
// publishes (AC-9), `playChain` sending one play in collected order (AC-7), what is ignored or
// shaken (AC-8), and the stagger in the batch budget (AC-10).

import type { CardId, PlayMove } from '@/engine';

import { cardsPlayedMs } from '../budget';
import { buildChainMap, nextFromMap } from '../chainMap';
import { humanStep, makeHarness, playUntil, type Harness } from './support/harness';

/** Plays until it is your `choose` turn with a chain to make (or the match ends). */
function untilChainTurn(h: Harness): boolean {
  const ready = () => {
    const { view: v, chainMap } = h.store.getState();
    return (
      v?.phase === 'over' ||
      (v?.current === 0 &&
        v.turn.stage === 'choose' &&
        // An open slam window would hold the chain (spec 0009).
        v.slamWindow === null &&
        (chainMap?.starters.length ?? 0) > 0)
    );
  };
  // Draw instead of playing so the hand grows and a chain turns up within a few turns.
  const end = h.sched.now + 20 * 60_000;
  while (!ready() && h.sched.now < end) {
    h.sched.advance(100);
    if (ready()) break;
    const { view: v, hints, overlay } = h.store.getState();
    if (v?.current === 0 && v.turn.stage === 'choose' && overlay === 'none' && hints?.canDraw) {
      h.runner.tapDraw(h.sched.now);
    } else humanStep(h);
  }
  return h.store.getState().view?.phase === 'playing' && ready();
}

/** The first chain of two the map offers. */
function twoChain(h: Harness): [CardId, CardId] {
  const { chainMap, hints } = h.store.getState();
  if (!chainMap || !hints) throw new Error('no chain map');
  for (const s of chainMap.starters) {
    const next = nextFromMap(chainMap, [s], hints.playable)[0];
    if (next !== undefined) return [s, next];
  }
  throw new Error('no two card chain');
}

function lastMove(h: Harness) {
  return h.runner.replay()?.moves.at(-1);
}

describe('modes (AC-3)', () => {
  it('Blitz turns on every built twist; Classic stays plain', () => {
    const blitz = makeHarness({ mode: 'blitz', seed: 3 });
    blitz.runner.start();
    const bv = blitz.store.getState().view;
    expect(blitz.store.getState().mode).toBe('blitz');
    // Spec 0009 AC-1, spec 0010 AC-1 and spec 0011 AC-1: Slam-In, the Shot Clock and the
    // bomb join Blitz once built.
    expect(bv?.rules.twists).toEqual({
      chains: true,
      meter: true,
      slamIn: true,
      shotClock: true,
      bomb: true,
    });
    // Spec 0008 AC-8: Blitz seats get characters, one each, all different.
    const ids = bv?.seats.map((s) => s.characterId) ?? [];
    expect(ids.every((id) => id !== null)).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
    expect(blitz.runner.replay()?.setup.characters).toEqual(ids);
    expect(blitz.runner.replay()?.setup.mode).toBe('blitz');

    const classic = makeHarness({ mode: 'classic', seed: 3 });
    classic.runner.start();
    expect(classic.store.getState().mode).toBe('classic');
    expect(classic.store.getState().view?.rules.twists).toMatchObject({
      chains: false,
      meter: false,
      slamIn: false,
    });
    expect(classic.store.getState().view?.seats.every((s) => s.characterId === null)).toBe(true);
  });

  it('rejects an unknown mode', () => {
    expect(() => makeHarness({ mode: 'turbo' as never })).toThrow(/bad setup/);
  });
});

describe('chain map publishing (AC-9)', () => {
  it('is set only on your choose turn in Blitz, and matches the engine view', () => {
    const h = makeHarness({ mode: 'blitz', seed: 11 });
    h.runner.start();
    let checkedYours = 0;
    let checkedOthers = 0;
    playUntil(
      h,
      () => {
        const { view: v, chainMap } = h.store.getState();
        if (!v) return false;
        if (v.current === 0 && v.turn.stage === 'choose' && v.phase === 'playing') {
          expect(chainMap).toEqual(buildChainMap(v));
          checkedYours += 1;
        } else {
          expect(chainMap).toBeNull();
          checkedOthers += 1;
        }
        return checkedYours >= 5 && checkedOthers >= 5;
      },
      { stepMs: 50, maxMs: 10 * 60_000 },
    );
    expect(checkedYours).toBeGreaterThanOrEqual(5);
  });

  it('is always null in Classic', () => {
    const h = makeHarness({ mode: 'classic', seed: 11 });
    h.runner.start();
    playUntil(
      h,
      () => {
        expect(h.store.getState().chainMap).toBeNull();
        return h.store.getState().view?.phase === 'over';
      },
      { maxMs: 5 * 60_000 },
    );
  });
});

describe('runner.playChain (AC-7, AC-8, AC-10)', () => {
  it('sends one play with the cards in collected order, the last on top', () => {
    const h = makeHarness({ mode: 'blitz', seed: 21 });
    h.runner.start();
    expect(untilChainTurn(h)).toBe(true);
    const chain = twoChain(h);
    const before = h.batches.length;

    h.runner.playChain(chain, h.sched.now);

    const move = lastMove(h) as PlayMove;
    expect(move).toMatchObject({ type: 'play', seat: 0, cards: chain });
    expect(move.blitz).toBeUndefined();
    const v = h.store.getState().view;
    expect(v?.topCard).toBe(chain[1]);
    expect(v?.meter).toBe(1);
    expect(h.store.getState().chainMap).toBeNull();

    const batch = h.batches[before];
    const played = batch?.events.findIndex((e) => e.type === 'cardsPlayed') ?? -1;
    expect(batch?.events[played]).toMatchObject({ type: 'cardsPlayed', cards: chain });
    expect(batch?.events.some((e) => e.type === 'meterChanged')).toBe(true);
    const total = batch?.durations.reduce((a, b) => a + b, 0) ?? 0;
    if (total < 2000) expect(batch?.durations[played]).toBe(cardsPlayedMs(2));
  });

  it('plays one collected card as a tap', () => {
    const h = makeHarness({ mode: 'blitz', seed: 21 });
    h.runner.start();
    expect(untilChainTurn(h)).toBe(true);
    const [first] = twoChain(h);
    h.runner.playChain([first], h.sched.now);
    expect(lastMove(h)).toMatchObject({ type: 'play', cards: [first] });
  });

  it('shakes the first card and leaves a breadcrumb when the engine rejects the chain', () => {
    const h = makeHarness({ mode: 'blitz', seed: 21 });
    h.runner.start();
    expect(untilChainTurn(h)).toBe(true);
    const { chainMap, hints, view: v } = h.store.getState();
    const [first] = twoChain(h);
    const allowed = new Set(nextFromMap(chainMap!, [first], hints!.playable));
    const bad = v!.hand.find((id) => id !== first && !allowed.has(id));
    if (bad === undefined) throw new Error('seed 21 gives no card to reject');
    const moves = h.runner.replay()?.moves.length;

    h.runner.playChain([first, bad], h.sched.now);

    expect(h.runner.replay()?.moves.length).toBe(moves);
    expect(h.shakes.at(-1)).toBe(first);
    expect(h.crumbs.at(-1)?.message).toBe('human move rejected');
  });

  it('ignores a chain off your choose turn and never holds it', () => {
    const h = makeHarness({ mode: 'blitz', seed: 21 });
    h.runner.start();
    expect(untilChainTurn(h)).toBe(true);
    const chain = twoChain(h);
    h.runner.playChain(chain, h.sched.now);
    // Your own turn is settling now: a second chain is not held for the next turn.
    expect(h.store.getState().view?.turn.stage).toBe('awaitingSettle');
    const moves = h.runner.replay()?.moves.length ?? 0;
    const hand = h.store.getState().view?.hand ?? [];
    const pair = hand.slice(0, 2);
    h.runner.playChain(pair, h.sched.now);
    h.sched.advance(5000);
    const mine = (h.runner.replay()?.moves ?? [])
      .slice(moves)
      .filter((m) => m.type === 'play' && m.seat === 0);
    expect(mine.every((m) => m.type === 'play' && m.cards.length === 1)).toBe(true);
    expect(h.shakes).not.toContain(pair[0]);
  });

  it('drops an armed BLITZ! from a chain that leaves more than 1 card', () => {
    const h = makeHarness({ mode: 'blitz', seed: 21 });
    h.runner.start();
    expect(untilChainTurn(h)).toBe(true);
    const chain = twoChain(h);
    expect(h.store.getState().view?.hand.length).toBeGreaterThan(3);
    h.store.setState({ blitzArmed: true });
    h.runner.playChain(chain, h.sched.now);
    expect((lastMove(h) as PlayMove).blitz).toBeUndefined();
  });
});

/** Plays single cards (never arming) until you hold 3 on a `choose` turn with a chain to make. */
function untilThreeWithChain(h: Harness): boolean {
  const ready = () => {
    const { view: v, chainMap } = h.store.getState();
    return (
      v?.current === 0 &&
      v.turn.stage === 'choose' &&
      v.hand.length === 3 &&
      // An open slam window would hold the chain (spec 0009).
      v.slamWindow === null &&
      (chainMap?.longestPlay ?? 0) >= 2
    );
  };
  playUntil(h, () => ready() || h.store.getState().view?.phase === 'over', { arm: false });
  return ready();
}

describe('BLITZ! with chains (AC-11)', () => {
  it('lights with 3 cards and a 2 card chain; the armed chain leaves you safe at 1', () => {
    // Bot slams (spec 0009) move the deal around, so take the first seed that gets there.
    let h: Harness | null = null;
    for (let seed = 5; seed < 45 && !h; seed++) {
      const tried = makeHarness({ mode: 'blitz', seed });
      tried.runner.start();
      if (untilThreeWithChain(tried)) h = tried;
    }
    if (!h) throw new Error('no seed reached 3 cards with a chain');
    const chain = twoChain(h);

    h.runner.tapBlitz(h.sched.now);
    expect(h.store.getState().blitzArmed).toBe(true);
    h.runner.playChain(chain, h.sched.now);

    expect(lastMove(h)).toMatchObject({ type: 'play', seat: 0, cards: chain, blitz: true });
    const v = h.store.getState().view;
    expect(v?.hand).toHaveLength(1);
    expect(v?.calledBlitz).toBe(true);
    // Safe: no BLITZ! window stays open on you, so no BLITZ! penalty can follow.
    expect(h.store.getState().view?.blitzDeadlines.some((w) => w.seat === 0)).toBe(false);
    const from = h.batches.length;
    h.sched.advance(5_000);
    const missed = h.batches
      .slice(from)
      .flatMap((b) => b.events)
      .some((e) => e.type === 'blitzMissed' && e.seat === 0);
    expect(missed).toBe(false);
    expect(h.reports).toEqual([]);
  });

  it('stays dark in Classic with the same 3 cards', () => {
    const h = makeHarness({ mode: 'classic', seed: 5 });
    h.runner.start();
    playUntil(
      h,
      () => {
        const v = h.store.getState().view;
        return (
          v?.phase === 'over' ||
          (v?.current === 0 && v.turn.stage === 'choose' && v.hand.length === 3)
        );
      },
      { arm: false },
    );
    const v = h.store.getState().view;
    expect(v?.phase).toBe('playing');
    expect(v?.hand).toHaveLength(3);
    h.runner.tapBlitz(h.sched.now);
    expect(h.store.getState().blitzArmed).toBe(false);
    expect(h.store.getState().chainMap).toBeNull();
  });
});

describe('longest chain on the result (AC-17)', () => {
  function finish(h: Harness) {
    playUntil(h, () => h.store.getState().status === 'over');
    h.sched.advance(5_000);
    return h.store.getState().result;
  }

  it('Blitz reports the longest chain you played', () => {
    const h = makeHarness({ mode: 'blitz', seed: 21 });
    h.runner.start();
    expect(untilChainTurn(h)).toBe(true);
    h.runner.playChain(twoChain(h), h.sched.now);
    const result = finish(h);
    expect(result).not.toBeNull();
    expect(result?.longestChain).toBeGreaterThanOrEqual(2);
  });

  it('Classic has no longest chain line', () => {
    const h = makeHarness({ mode: 'classic', seed: 21 });
    h.runner.start();
    const result = finish(h);
    expect(result).not.toBeNull();
    expect(result?.longestChain).toBeNull();
  });
});
