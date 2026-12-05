// Shot Clock (spec 0002 AC-21; spec 0010 AC-1 to AC-3): deadlines at settle, timeouts in both
// stages, how the clock meets stacks, shields, powers, slams, BLITZ! windows and freezes, the
// setup check, and a seeded simulation with every built twist.

import { createMatch } from '../create';
import { CARD_COUNT } from '../cards';
import { resolveRules } from '../ruleset';
import { rotateCharacters } from '../characters';
import { builtTwists } from '../rules/twists';
import { randomPolicy, simulate } from '../simulate';
import type { CardId, EngineEvent, MatchState, Move, RulesOverrides, Setup } from '../types';
import {
  act,
  craft,
  eventTypes,
  num,
  ok,
  rejects,
  run,
  wild4,
  type CraftOptions,
} from './support/fixtures';

const CLOCK: RulesOverrides = { twists: { shotClock: true } };
const DRAWN = num('a', 9);

const ofType = <T extends EngineEvent['type']>(events: EngineEvent[], type: T) =>
  events.filter((e): e is Extract<EngineEvent, { type: T }> => e.type === type);

/** 3 seats, seat 0's turn waiting for `settle`, with the clock on unless `rules` says else. */
function waiting(o: Partial<CraftOptions> = {}): MatchState {
  const s = craft({
    hands: [
      [num('a', 5), num('b', 7), num('c', 9)],
      [num('d', 1), num('d', 2), num('d', 3)],
      [num('b', 1), num('b', 2), num('b', 3)],
    ],
    discard: [num('a', 3)],
    // Top last: a playable a9, so a draw leads to the drawn decision.
    drawPile: [num('c', 1), num('c', 2), num('c', 4), num('c', 5), num('c', 6), DRAWN],
    activeColor: 'a',
    rules: CLOCK,
    ...o,
  });
  s.turn = { stage: 'awaitingSettle', after: 'choose', drawnCard: null, deadline: null };
  return s;
}

/** Seat 0's turn settled at 0: its clock runs out at 6000. */
const running = (o: Partial<CraftOptions> = {}) => ok(waiting(o), { type: 'settle', at: 0 }).state;

const tick = (at: number): Move => ({ type: 'tick', at });

describe('deadlines at settle (spec 0010 AC-1)', () => {
  it('settle + turnMs in choose, settle + drawDecisionMs in a drawn decision', () => {
    const s = ok(waiting(), { type: 'settle', at: 250 }).state;
    expect(s.turn).toMatchObject({ stage: 'choose', deadline: 6250 });

    const drawn = run(s, [
      { type: 'draw', seat: 0, at: 1000 },
      { type: 'settle', at: 1400 },
    ]).state;
    expect(drawn.turn).toMatchObject({ stage: 'drawnDecision', drawnCard: DRAWN, deadline: 4400 });
  });

  it('is null while a turn waits for settle, and after any move that ends the turn', () => {
    const s = running();
    const played = ok(s, { type: 'play', seat: 0, cards: [num('a', 5)], at: 100 }).state;
    expect(played.turn).toMatchObject({ stage: 'awaitingSettle', deadline: null });
    const next = ok(played, { type: 'settle', at: 300 }).state;
    expect(next.current).toBe(1);
    expect(next.turn.deadline).toBe(6300);
  });

  it('a firePower clears it and the next settle restarts it in full', () => {
    const s = waiting({ rules: { twists: { shotClock: true, meter: true } } });
    const seat = s.seats[0];
    if (!seat) throw new Error('no seat 0');
    seat.characterId = 'aegis';
    seat.meter = 5;
    const settled = ok(s, { type: 'settle', at: 0 }).state;
    const fired = ok(settled, { type: 'firePower', seat: 0, at: 5000 }).state;
    expect(fired.turn).toMatchObject({ stage: 'awaitingSettle', deadline: null });
    const again = ok(fired, { type: 'settle', at: 5400 }).state;
    expect(again.current).toBe(0);
    expect(again.turn).toMatchObject({ stage: 'choose', deadline: 11_400 });
  });

  it('stays null in every state with the clock off', () => {
    const s = ok(waiting({ rules: {} }), { type: 'settle', at: 0 }).state;
    expect(s.turn.deadline).toBeNull();
    const seen = new Set<number | null>();
    for (const seats of [2, 3, 4] as const) {
      for (let seed = 0; seed < 20; seed++) {
        const twists = { ...builtTwists(), shotClock: false };
        simulate(
          {
            seed,
            rules: resolveRules('classic', { seats, twists }),
            characters: rotateCharacters(seed, seats),
          },
          randomPolicy,
          { onMove: (state) => seen.add(state.turn.deadline) },
        );
      }
    }
    expect([...seen]).toEqual([null]);
  });
});

describe('a timeout in choose (spec 0002 AC-21)', () => {
  it('draws 1, counts in stats.timeouts, and passes the turn', () => {
    const s = running();
    const top = s.drawPile[s.drawPile.length - 1] as CardId;
    const r = ok(s, tick(6000));
    expect(eventTypes(r.events)).toEqual(['timeout', 'cardDrawn', 'turnStarted']);
    expect(r.events[0]).toEqual({ type: 'timeout', at: 6000, seat: 0, stage: 'choose' });
    expect(r.events[1]).toEqual({
      type: 'cardDrawn',
      at: 6000,
      seat: 0,
      card: top,
      reason: 'timeout',
    });
    expect(r.state.seats[0]?.hand).toContain(top);
    expect(r.state.seats[0]?.stats.timeouts).toBe(1);
    expect(r.state.current).toBe(1);
    expect(r.state.turn).toMatchObject({ stage: 'awaitingSettle', deadline: null });
  });

  it('under a pending stack takes the stack instead', () => {
    const s = running({ penalty: 4, discard: [wild4()], activeColor: 'a' });
    const r = ok(s, tick(6000));
    expect(ofType(r.events, 'penaltyTaken')).toEqual([
      { type: 'penaltyTaken', at: 6000, seat: 0, amount: 4, drawn: 4 },
    ]);
    expect(ofType(r.events, 'cardDrawn').every((e) => e.reason === 'penalty')).toBe(true);
    expect(r.state.seats[0]?.hand).toHaveLength(7);
    expect(r.state.seats[0]?.stats.timeouts).toBe(1);
    expect(r.state.penalty).toBeNull();
  });

  it('with a shield bounces the stack on, still pending', () => {
    const s = running({ penalty: 2, discard: [act('a', 'draw2')] });
    const seat = s.seats[0];
    if (!seat) throw new Error('no seat 0');
    seat.shield = 1;
    const r = ok(s, tick(6000));
    expect(eventTypes(r.events)).toEqual([
      'timeout',
      'penaltyBounced',
      'shieldDown',
      'turnStarted',
    ]);
    expect(r.state.seats[0]?.hand).toHaveLength(3);
    expect(r.state.penalty).toEqual({ amount: 2 });
    expect(r.state.current).toBe(1);
  });

  it('skips a frozen next seat, which thaws', () => {
    const s = running();
    const frozen = s.seats[1];
    if (!frozen) throw new Error('no seat 1');
    frozen.frozen = true;
    const r = ok(s, tick(6000));
    expect(ofType(r.events, 'turnSkipped')).toEqual([
      { type: 'turnSkipped', at: 6000, seat: 1, reason: 'freeze' },
    ]);
    expect(r.state.current).toBe(2);
    expect(r.state.seats[1]?.frozen).toBe(false);
  });
});

describe('a timeout in the drawn decision (spec 0002 AC-21)', () => {
  it('keeps the card exactly as keep does, with no stat', () => {
    const drawn = run(running(), [
      { type: 'draw', seat: 0, at: 1000 },
      { type: 'settle', at: 1000 },
    ]).state;
    const timedOut = ok(drawn, tick(4000));
    const kept = ok(drawn, { type: 'keep', seat: 0, at: 3999 });
    expect(eventTypes(timedOut.events)).toEqual(['timeout', 'turnStarted']);
    expect(timedOut.events[0]).toEqual({
      type: 'timeout',
      at: 4000,
      seat: 0,
      stage: 'drawnDecision',
    });
    expect(timedOut.state.seats[0]?.hand).toContain(DRAWN);
    expect(timedOut.state.seats[0]?.stats.timeouts).toBe(0);
    // The same table as a keep, but for the clock.
    const strip = (st: MatchState) => ({ ...st, now: 0 });
    expect(strip(timedOut.state)).toEqual(strip(kept.state));
  });
});

describe('the time contract (spec 0002 AC-13)', () => {
  it('rejects a move at exactly the deadline, and a tick at any other time', () => {
    const s = running();
    rejects(s, { type: 'draw', seat: 0, at: 6000 }, 'DEADLINE_PENDING');
    rejects(s, { type: 'play', seat: 0, cards: [num('a', 5)], at: 6001 }, 'DEADLINE_PENDING');
    rejects(s, tick(5999), 'BAD_TICK');
    rejects(s, tick(6001), 'BAD_TICK');
    // A move just before it is fine.
    ok(s, { type: 'draw', seat: 0, at: 5999 });
  });
});

describe('deadlines due at the same at (spec 0002 tick order)', () => {
  it('a BLITZ! window is missed first, then the turn times out', () => {
    const s = running();
    s.blitzWindows.push({ seat: 1, deadline: 6000 });
    const r = ok(s, tick(6000));
    expect(eventTypes(r.events)).toEqual([
      'blitzMissed',
      'cardDrawn',
      'cardDrawn',
      'timeout',
      'cardDrawn',
      'turnStarted',
    ]);
    expect(ofType(r.events, 'cardDrawn').map((e) => [e.seat, e.reason])).toEqual([
      [1, 'blitzPenalty'],
      [1, 'blitzPenalty'],
      [0, 'timeout'],
    ]);
  });

  describe('a slam window close and a turn deadline', () => {
    const TARGET = num('a', 5, 0);
    const TWIN = num('a', 5, 1);
    /** Seat 0 played a5; seat 1's window is open 100 to 1300 and, forced here, so is its clock. */
    function both(): MatchState {
      const s = craft({
        hands: [
          [TARGET, num('b', 2), num('c', 3)],
          [num('a', 7), num('b', 7), num('d', 9)],
          [TWIN, num('c', 6), num('d', 2)],
        ],
        discard: [num('a', 3)],
        activeColor: 'a',
        rules: { twists: { shotClock: true, slamIn: true } },
      });
      const opened = run(s, [
        { type: 'play', seat: 0, cards: [TARGET], at: 100 },
        { type: 'settle', at: 100 },
      ]).state;
      expect(opened.turn.deadline).toBe(6100);
      // Valid rules keep the clock above the window, so the clash is forced by hand.
      opened.turn.deadline = 1300;
      return opened;
    }

    it('a winning slam ends the turn first, so no timeout fires; the slammer starts at its settle', () => {
      const claimed = ok(both(), { type: 'slam', seat: 2, card: TWIN, at: 200 }).state;
      const r = ok(claimed, tick(1300));
      expect(eventTypes(r.events)).not.toContain('timeout');
      expect(ofType(r.events, 'slamWon')).toHaveLength(1);
      expect(r.state.turn.deadline).toBeNull();
      const next = ok(r.state, { type: 'settle', at: 1500 }).state;
      expect(next.turn.deadline).toBe(7500);
    });

    it('a held move applies first, so no timeout fires', () => {
      const held = ok(both(), { type: 'draw', seat: 1, at: 200 }).state;
      const r = ok(held, tick(1300));
      expect(eventTypes(r.events)).not.toContain('timeout');
      expect(ofType(r.events, 'cardDrawn')[0]?.reason).toBe('draw');
    });

    it('with nothing to resolve, the window closes and then the turn times out', () => {
      const r = ok(both(), tick(1300));
      expect(eventTypes(r.events).slice(0, 3)).toEqual([
        'slamWindowClosed',
        'timeout',
        'cardDrawn',
      ]);
    });
  });
});

describe('setup (spec 0010 AC-1)', () => {
  it('refuses clocks that do not outlast the slam window', () => {
    const rules = (o: RulesOverrides) => resolveRules('classic', { seats: 2, ...o });
    expect(() => createMatch({ seed: 1, rules: rules({ turnMs: 1200 }) })).toThrow(RangeError);
    expect(() => createMatch({ seed: 1, rules: rules({ drawDecisionMs: 1000 }) })).toThrow(
      /slamWindowMs/,
    );
    expect(() =>
      createMatch({ seed: 1, rules: rules({ turnMs: 1201, drawDecisionMs: 1201 }) }),
    ).not.toThrow();
  });
});

describe('simulate with the Shot Clock (spec 0010 AC-3)', () => {
  const setupFor = (seed: number, seats: 2 | 3 | 4): Setup => ({
    seed,
    rules: resolveRules('classic', { seats, twists: builtTwists() }),
    characters: rotateCharacters(seed, seats),
  });

  it('finishes 1000 seeded matches with every built twist, timing out in both stages', () => {
    const timeouts = { choose: 0, drawnDecision: 0 };
    // Every built twist includes the bomb since #12, so the deck is 106 cards (spec 0011 AC-1).
    const marks = new Uint8Array(CARD_COUNT);
    for (let seed = 0; seed < 1000; seed++) {
      const seats = ([2, 3, 4] as const)[seed % 3] as 2 | 3 | 4;
      let chooseTimeouts = 0;
      const onMove = (state: MatchState, move: Move, events: EngineEvent[]): void => {
        for (const e of events) {
          if (e.type !== 'timeout') continue;
          timeouts[e.stage] += 1;
          if (e.stage === 'choose') chooseTimeouts += 1;
        }
        marks.fill(0);
        let count = 0;
        const mark = (id: CardId): void => {
          count += 1;
          marks[id] = 1;
        };
        state.drawPile.forEach(mark);
        state.discard.forEach(mark);
        for (const seat of state.seats) seat.hand.forEach(mark);
        if (count !== CARD_COUNT || !marks.every((m) => m === 1)) {
          throw new Error(`seed ${seed}: cards not conserved after ${move.type}`);
        }
      };
      // simulate throws on any rejected move.
      const { state: end } = simulate(setupFor(seed, seats), randomPolicy, { onMove });
      if (end.phase !== 'over') throw new Error(`seed ${seed} did not finish`);
      const counted = end.seats.reduce((sum, seat) => sum + seat.stats.timeouts, 0);
      if (counted !== chooseTimeouts) {
        throw new Error(
          `seed ${seed}: stats.timeouts ${counted}, choose timeouts ${chooseTimeouts}`,
        );
      }
    }
    expect(timeouts.choose).toBeGreaterThan(0);
    expect(timeouts.drawnDecision).toBeGreaterThan(0);
  }, 10_000);
});
