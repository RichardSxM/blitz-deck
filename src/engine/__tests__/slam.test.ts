// Slam-In (spec 0002 AC-22, AC-23; spec 0009 AC-1 to AC-4): the window, claims, held moves,
// the resolution at close, the twin helpers, and a seeded simulation with every built twist.

import * as fc from 'fast-check';
import { CARD_COUNT } from '../cards';

import { apply } from '../apply';
import { rotateCharacters } from '../characters';
import { createMatch } from '../create';
import { nextDeadline } from '../deadline';
import { resolveRules } from '../ruleset';
import { slamTwin } from '../rules/slam';
import { builtTwists } from '../rules/twists';
import { randomPolicy, simulate } from '../simulate';
import type { CardId, EngineEvent, MatchState, Move, RulesOverrides, Setup } from '../types';
import { legalPlays, view } from '../view';
import { act, craft, eventTypes, num, ok, rejects, run, wild, wild4 } from './support/fixtures';

const SLAM: RulesOverrides = { twists: { slamIn: true } };
const TWIN = num('a', 5, 1);
const TARGET = num('a', 5, 0);

const ofType = <T extends EngineEvent['type']>(events: EngineEvent[], type: T) =>
  events.filter((e): e is Extract<EngineEvent, { type: T }> => e.type === type);

/**
 * 4 seats, seat 0 to play. Seat 2 holds the twin of seat 0's a5. Seat 1 is next and can
 * answer with a7 or draw.
 */
function table(rules: RulesOverrides = SLAM, hands?: CardId[][]): MatchState {
  return craft({
    hands: hands ?? [
      [TARGET, num('b', 2), num('c', 3)],
      [num('a', 7), num('b', 7), num('d', 9)],
      [TWIN, num('c', 6), num('d', 2)],
      [num('b', 8), num('c', 8)],
    ],
    discard: [num('a', 3)],
    activeColor: 'a',
    rules,
  });
}

/** Seat 0 plays `card` at 100 and the play settles at 100: the window is open 100 to 1300. */
function opened(state = table(), card: CardId = TARGET) {
  return run(state, [
    { type: 'play', seat: 0, cards: [card], at: 100 },
    { type: 'settle', at: 100 },
  ]);
}

const close = (s: MatchState) => ok(s, { type: 'tick', at: 1300 });

describe('the window (spec 0002 AC-22)', () => {
  it('is pending after a slammable play and opens at settle for slamWindowMs', () => {
    const played = ok(table(), { type: 'play', seat: 0, cards: [TARGET], at: 100 });
    expect(played.state.slamWindow).toEqual({
      target: TARGET,
      playedBy: 0,
      opensAt: null,
      closesAt: null,
      claims: [],
    });
    expect(eventTypes(played.events)).not.toContain('slamWindowOpened');
    const settled = ok(played.state, { type: 'settle', at: 100 });
    expect(ofType(settled.events, 'slamWindowOpened')).toEqual([
      { type: 'slamWindowOpened', at: 100, target: TARGET, opensAt: 100, closesAt: 1300 },
    ]);
    expect(nextDeadline(settled.state)).toBe(1300);
  });

  it('opens when no seat holds the twin: hands are never checked', () => {
    const s = table(SLAM, [
      [TARGET, num('b', 2)],
      [num('a', 7), num('b', 7)],
      [num('c', 6), num('d', 2)],
      [num('b', 8), num('c', 8)],
    ]);
    const { events } = opened(s);
    expect(eventTypes(events)).toContain('slamWindowOpened');
  });

  it('closes with no winner and leaves the turn with the next seat', () => {
    const { state } = opened();
    const r = close(state);
    expect(r.events).toEqual([{ type: 'slamWindowClosed', at: 1300, winner: null }]);
    expect(r.state.slamWindow).toBeNull();
    expect(r.state.current).toBe(1);
    expect(r.state.turn.stage).toBe('choose');
  });

  it.each([
    ['a Wild', wild(0), { color: 'b' as const }],
    ['a Wild +4', wild4(0), { color: 'b' as const }],
  ])('never opens after %s', (_name, card, extra) => {
    const s = table(SLAM, [
      [card, num('b', 2)],
      [num('a', 7), num('b', 7)],
      [TWIN, num('d', 2)],
      [num('b', 8), num('c', 8)],
    ]);
    const r = run(s, [
      { type: 'play', seat: 0, cards: [card], at: 100, ...extra },
      { type: 'settle', at: 100 },
    ]);
    expect(r.state.slamWindow).toBeNull();
    expect(eventTypes(r.events)).not.toContain('slamWindowOpened');
  });

  it('never opens after a play that ends the match', () => {
    const s = table(SLAM, [[TARGET], [num('a', 7)], [TWIN, num('d', 2)], [num('b', 8)]]);
    const r = ok(s, { type: 'play', seat: 0, cards: [TARGET], at: 100 });
    expect(r.state.phase).toBe('over');
    expect(r.state.slamWindow).toBeNull();
  });

  it('never opens with Slam-In off (Classic)', () => {
    const r = opened(table({}));
    expect(r.state.slamWindow).toBeNull();
    expect(eventTypes(r.events)).not.toContain('slamWindowOpened');
  });

  it('after a chain, only the last card can be slammed', () => {
    const rules: RulesOverrides = { twists: { slamIn: true, chains: true } };
    const s = table(rules, [
      [TARGET, num('a', 6, 0), num('b', 2)],
      [num('b', 7), num('d', 9)],
      [TWIN, num('d', 2)],
      [num('a', 6, 1), num('c', 8)],
    ]);
    const { state } = run(s, [
      { type: 'play', seat: 0, cards: [TARGET, num('a', 6, 0)], at: 100 },
      { type: 'settle', at: 100 },
    ]);
    expect(state.slamWindow?.target).toBe(num('a', 6, 0));
    expect(slamTwin(view(state, 2))).toBeNull();
    expect(slamTwin(view(state, 3))).toBe(num('a', 6, 1));
    rejects(state, { type: 'slam', seat: 2, card: TWIN, at: 500 }, 'NOT_A_TWIN');
  });
});

describe('the twin helpers (spec 0009 AC-2)', () => {
  it('slamTwin names the twin while a window exists; slammable only while it is open', () => {
    const played = ok(table(), { type: 'play', seat: 0, cards: [TARGET], at: 100 });
    // Pending: the twin is known, but it cannot be slammed yet.
    expect(slamTwin(view(played.state, 2))).toBe(TWIN);
    expect(legalPlays(view(played.state, 2)).slammable).toBeNull();
    const settled = ok(played.state, { type: 'settle', at: 100 });
    expect(legalPlays(view(settled.state, 2)).slammable).toBe(TWIN);
    // Never the player, never a seat without the twin.
    expect(slamTwin(view(settled.state, 0))).toBeNull();
    expect(slamTwin(view(settled.state, 1))).toBeNull();
    expect(slamTwin(view(settled.state, 3))).toBeNull();
  });

  it('is null once the seat has claimed, and after the window closes', () => {
    const { state } = opened();
    const claimed = ok(state, { type: 'slam', seat: 2, card: TWIN, at: 500 });
    expect(slamTwin(view(claimed.state, 2))).toBeNull();
    expect(view(claimed.state, 2).slamWindow?.myClaim).toEqual({ seat: 2, card: TWIN, at: 500 });
    expect(view(claimed.state, 1).slamWindow?.myClaim).toBeNull();
    const closed = close(opened().state);
    expect(slamTwin(view(closed.state, 2))).toBeNull();
  });

  it('the next seat sees both its plays and its twin', () => {
    const s = table(SLAM, [
      [TARGET, num('b', 2)],
      [TWIN, num('a', 7), num('d', 9)],
      [num('c', 6), num('d', 2)],
      [num('b', 8), num('c', 8)],
    ]);
    const { state } = opened(s);
    const legal = legalPlays(view(state, 1));
    expect(legal.slammable).toBe(TWIN);
    expect(legal.playable).toContain(num('a', 7));
  });
});

describe('a winning slam (spec 0002 AC-22)', () => {
  it('takes the turn: seats in between are skipped and play continues from the slammer', () => {
    const rules: RulesOverrides = { twists: { slamIn: true, meter: true } };
    const { state } = opened(table(rules));
    const claimed = ok(state, { type: 'slam', seat: 2, card: TWIN, at: 450 });
    expect(claimed.events).toEqual([]);
    const r = close(claimed.state);
    expect(eventTypes(r.events)).toEqual([
      'slamWindowClosed',
      'turnSkipped',
      'slamWon',
      'meterChanged',
      'turnStarted',
    ]);
    expect(ofType(r.events, 'slamWindowClosed')[0]?.winner).toBe(2);
    expect(ofType(r.events, 'turnSkipped')).toEqual([{ type: 'turnSkipped', at: 1300, seat: 1 }]);
    expect(ofType(r.events, 'slamWon')).toEqual([
      { type: 'slamWon', at: 1300, seat: 2, card: TWIN },
    ]);
    const s = r.state;
    expect(s.discard.at(-1)).toBe(TWIN);
    expect(s.seats[2]?.hand).not.toContain(TWIN);
    expect(s.seats[2]?.meter).toBe(1);
    expect(s.seats[2]?.stats.slams).toBe(1);
    expect(s.seats[2]?.stats.cardsPlayed).toBe(1);
    expect(s.current).toBe(3);
    expect(s.turn.stage).toBe('awaitingSettle');
    // A slam cannot be slammed: no window after it.
    expect(s.slamWindow).toBeNull();
    const settled = ok(s, { type: 'settle', at: 1300 });
    expect(eventTypes(settled.events)).not.toContain('slamWindowOpened');
  });

  it('by the next seat skips nobody', () => {
    const s = table(SLAM, [
      [TARGET, num('b', 2)],
      [TWIN, num('a', 7), num('d', 9)],
      [num('c', 6), num('d', 2)],
      [num('b', 8), num('c', 8)],
    ]);
    const { state } = opened(s);
    const r = close(ok(state, { type: 'slam', seat: 1, card: TWIN, at: 300 }).state);
    expect(eventTypes(r.events)).not.toContain('turnSkipped');
    expect(r.state.current).toBe(2);
  });

  it('with a Skip skips the seat after the slammer too', () => {
    const skip = act('a', 'skip', 0);
    const twin = act('a', 'skip', 1);
    const s = table(SLAM, [
      [skip, num('b', 2)],
      [num('a', 7), num('b', 7)],
      [num('c', 6), num('d', 2)],
      [twin, num('c', 8)],
    ]);
    // Seat 0's Skip skips seat 1, so seat 2 is current. Seat 3 slams the twin Skip.
    const { state } = opened(s, skip);
    expect(state.current).toBe(2);
    const r = close(ok(state, { type: 'slam', seat: 3, card: twin, at: 300 }).state);
    expect(ofType(r.events, 'turnSkipped').map((e) => e.seat)).toEqual([2, 0]);
    expect(r.state.current).toBe(1);
  });

  it('a slammed Draw 2 on a stack adds 2 and aims past the slammer; the faced seat draws nothing', () => {
    const d2 = act('a', 'draw2', 0);
    const twin = act('a', 'draw2', 1);
    const rules: RulesOverrides = { twists: { slamIn: true, meter: true } };
    const s = table(rules, [
      [d2, num('b', 2)],
      [num('b', 7), num('d', 9)],
      [twin, num('c', 6), num('d', 2)],
      [num('b', 8), num('c', 8)],
    ]);
    const { state } = opened(s, d2);
    expect(state.penalty).toEqual({ amount: 2 });
    const r = close(ok(state, { type: 'slam', seat: 2, card: twin, at: 300 }).state);
    expect(r.state.penalty).toEqual({ amount: 4 });
    expect(ofType(r.events, 'penaltyStacked')).toEqual([
      { type: 'penaltyStacked', at: 1300, seat: 2, amount: 4, target: 3 },
    ]);
    expect(r.state.seats[1]?.hand).toHaveLength(2);
    expect(eventTypes(r.events)).not.toContain('penaltyTaken');
    // The slam +1, not the stack +1 on top.
    expect(r.state.seats[2]?.meter).toBe(1);
    expect(r.state.seats[2]?.stats.stacksPassed).toBe(1);
    expect(r.state.current).toBe(3);
  });

  it('arms BLITZ! when the claim carried it and the slam leaves 1 card', () => {
    const s = table(SLAM, [
      [TARGET, num('b', 2)],
      [num('a', 7), num('b', 7)],
      [TWIN, num('d', 2)],
      [num('b', 8), num('c', 8)],
    ]);
    const { state } = opened(s);
    const r = close(ok(state, { type: 'slam', seat: 2, card: TWIN, blitz: true, at: 300 }).state);
    expect(r.state.seats[2]?.calledBlitz).toBe(true);
    expect(eventTypes(r.events)).toContain('blitzCalled');
  });

  it('that empties the hand ends the match after the slam', () => {
    const s = table(SLAM, [
      [TARGET, num('b', 2)],
      [num('a', 7), num('b', 7)],
      [TWIN],
      [num('b', 8), num('c', 8)],
    ]);
    const { state } = opened(s);
    const r = close(ok(state, { type: 'slam', seat: 2, card: TWIN, at: 300 }).state);
    expect(eventTypes(r.events).slice(-2)).toEqual(['slamWon', 'matchOver']);
    expect(r.state.result?.[0]?.seat).toBe(2);
  });
});

describe('ties (spec 0002 AC-22)', () => {
  /** Crafted: seat 3 is given a copy of the twin too, so two claims can race. */
  function twoClaims(seed: number) {
    const s = table();
    s.rng = createMatch({ seed, rules: s.rules }).state.rng;
    const { state } = opened(s);
    state.seats[3]?.hand.push(TWIN);
    return run(state, [
      { type: 'slam', seat: 3, card: TWIN, at: 500 },
      { type: 'slam', seat: 2, card: TWIN, at: 500 },
    ]).state;
  }

  it('are broken by the seeded RNG, the same way on replay', () => {
    const winners = new Set<number>();
    for (let seed = 1; seed <= 20; seed++) {
      const before = twoClaims(seed);
      const a = close(before);
      const b = close(twoClaims(seed));
      expect(a.events).toEqual(b.events);
      expect(a.state.rng).not.toEqual(before.rng);
      const won = ofType(a.events, 'slamWon')[0];
      if (won) winners.add(won.seat);
    }
    expect([...winners].sort()).toEqual([2, 3]);
  });

  it('draw no RNG when the earliest claim is alone', () => {
    const { state } = opened();
    const claimed = ok(state, { type: 'slam', seat: 2, card: TWIN, at: 500 }).state;
    expect(close(claimed).state.rng).toEqual(claimed.rng);
  });
});

describe('held moves (spec 0002 AC-23)', () => {
  it('a move by the current seat while the window is open is held, then applied at close', () => {
    const { state } = opened();
    const held = ok(state, { type: 'play', seat: 1, cards: [num('a', 7)], at: 400 });
    expect(held.events).toEqual([{ type: 'moveHeld', at: 400, seat: 1 }]);
    expect(held.state.heldMove).toEqual({ type: 'play', seat: 1, cards: [num('a', 7)], at: 400 });
    expect(held.state.seats[1]?.hand).toContain(num('a', 7));
    expect(view(held.state, 1).heldMove).not.toBeNull();
    expect(view(held.state, 2).heldMove).toBeNull();
    expect(legalPlays(view(held.state, 1)).playable).toEqual([]);
    const r = close(held.state);
    expect(eventTypes(r.events)).toEqual(['slamWindowClosed', 'cardsPlayed', 'turnStarted']);
    // Applied with its own `at`.
    expect(ofType(r.events, 'cardsPlayed')[0]?.at).toBe(400);
    expect(r.state.current).toBe(2);
    // The applied play leaves its own pending window.
    expect(r.state.slamWindow?.target).toBe(num('a', 7));
    expect(r.state.slamWindow?.opensAt).toBeNull();
  });

  it('is dropped by an earlier claim (heldMoveRejected), even one stamped below now', () => {
    const { state } = opened();
    const s = run(state, [
      { type: 'play', seat: 1, cards: [num('a', 7)], at: 900 },
      { type: 'slam', seat: 2, card: TWIN, at: 600 },
    ]).state;
    expect(s.now).toBe(900);
    const r = close(s);
    expect(eventTypes(r.events).slice(0, 4)).toEqual([
      'heldMoveRejected',
      'slamWindowClosed',
      'turnSkipped',
      'slamWon',
    ]);
    expect(r.state.seats[1]?.hand).toContain(num('a', 7));
    expect(r.state.heldMove).toBeNull();
  });

  it('wins when earlier than every claim, and the claims are dropped', () => {
    const { state } = opened();
    const s = run(state, [
      { type: 'play', seat: 1, cards: [num('a', 7)], at: 400 },
      { type: 'slam', seat: 2, card: TWIN, at: 600 },
    ]).state;
    const r = close(s);
    expect(ofType(r.events, 'slamWindowClosed')[0]?.winner).toBeNull();
    expect(eventTypes(r.events)).not.toContain('slamWon');
    expect(r.state.seats[2]?.hand).toContain(TWIN);
    expect(r.state.seats[1]?.hand).not.toContain(num('a', 7));
  });

  it('loses to a claim at the same at', () => {
    const { state } = opened();
    const s = run(state, [
      { type: 'play', seat: 1, cards: [num('a', 7)], at: 500 },
      { type: 'slam', seat: 2, card: TWIN, at: 500 },
    ]).state;
    const r = close(s);
    expect(ofType(r.events, 'slamWon')[0]?.seat).toBe(2);
    expect(eventTypes(r.events)).toContain('heldMoveRejected');
  });

  it('a held draw is applied at close', () => {
    const { state } = opened();
    const s = ok(state, { type: 'draw', seat: 1, at: 400 }).state;
    expect(s.seats[1]?.hand).toHaveLength(3);
    const r = close(s);
    expect(r.state.seats[1]?.hand).toHaveLength(4);
  });

  it('a held firePower dropped by a slam leaves the meter full', () => {
    const rules: RulesOverrides = { twists: { slamIn: true, meter: true } };
    const s0 = table(rules);
    const seat1 = s0.seats[1];
    if (!seat1) throw new Error('no seat 1');
    seat1.characterId = 'aegis';
    seat1.meter = 5;
    const { state } = opened(s0);
    const s = run(state, [
      { type: 'firePower', seat: 1, at: 700 },
      { type: 'slam', seat: 2, card: TWIN, at: 600 },
    ]).state;
    const r = close(s);
    expect(eventTypes(r.events)).toContain('heldMoveRejected');
    expect(eventTypes(r.events)).not.toContain('powerFired');
    expect(r.state.seats[1]?.meter).toBe(5);
    expect(r.state.seats[1]?.shield).toBe(0);
  });
});

describe('rejected slam moves change nothing and draw no RNG (spec 0009 AC-3)', () => {
  it('NO_SLAM_WINDOW: no window, a pending window, or an at outside the window', () => {
    rejects(table(), { type: 'slam', seat: 2, card: TWIN, at: 100 }, 'NO_SLAM_WINDOW');
    const pending = ok(table(), { type: 'play', seat: 0, cards: [TARGET], at: 100 }).state;
    rejects(pending, { type: 'slam', seat: 2, card: TWIN, at: 100 }, 'NO_SLAM_WINDOW');
    const { state } = opened();
    rejects(state, { type: 'slam', seat: 2, card: TWIN, at: 99 }, 'NO_SLAM_WINDOW');
  });

  it('NOT_A_TWIN, OWN_PLAY, ALREADY_CLAIMED and MOVE_ALREADY_HELD', () => {
    const { state } = opened();
    rejects(state, { type: 'slam', seat: 2, card: num('c', 6), at: 500 }, 'NOT_A_TWIN');
    rejects(state, { type: 'slam', seat: 0, card: num('b', 2), at: 500 }, 'OWN_PLAY');
    const claimed = ok(state, { type: 'slam', seat: 2, card: TWIN, at: 500 }).state;
    rejects(claimed, { type: 'slam', seat: 2, card: TWIN, at: 600 }, 'ALREADY_CLAIMED');
    const held = ok(state, { type: 'draw', seat: 1, at: 400 }).state;
    rejects(held, { type: 'play', seat: 1, cards: [num('a', 7)], at: 500 }, 'MOVE_ALREADY_HELD');
  });

  it('a held move is checked when it is made', () => {
    const { state } = opened();
    rejects(state, { type: 'play', seat: 1, cards: [num('b', 7)], at: 400 }, 'NO_MATCH');
    rejects(state, { type: 'draw', seat: 3, at: 400 }, 'NOT_YOUR_TURN');
  });

  it('TWIST_DISABLED with Slam-In off', () => {
    rejects(table({}), { type: 'slam', seat: 2, card: TWIN, at: 100 }, 'TWIST_DISABLED');
  });
});

// ---------------------------------------------------------------------------
// Seeded matches with every built twist (spec 0009 AC-4)

const setupFor = (seed: number, seats: 2 | 3 | 4): Setup => ({
  seed,
  rules: resolveRules('classic', { seats, twists: builtTwists() }),
  characters: rotateCharacters(seed, seats),
});

/** Replays a match's moves, handing each state before a move to `visit`. */
function replay(setup: Setup, moves: Move[], visit: (before: MatchState, move: Move) => void) {
  let state = createMatch(setup).state;
  for (const move of moves) {
    visit(state, move);
    const r = apply(state, move);
    if (!r.ok) throw new Error(`replay rejected ${move.type}: ${r.error}`);
    state = r.state;
  }
}

describe('slam claims agree with the hints (spec 0009 AC-2, spec 0002 AC-18)', () => {
  it('a claim with the slammable card at any at in the open window is accepted', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0xffff_ffff }),
        fc.constantFrom<2 | 3 | 4>(2, 3, 4),
        fc.double({ min: 0, max: 1, noNaN: true, maxExcluded: true }),
        (seed, seats, u) => {
          const setup = setupFor(seed, seats);
          const { moves } = simulate(setup, randomPolicy);
          replay(setup, moves, (before, move) => {
            const w = before.slamWindow;
            if (w?.opensAt == null || w.closesAt == null) return;
            for (let seat = 0; seat < seats; seat++) {
              const slammable = legalPlays(view(before, seat)).slammable;
              if (slammable === null) continue;
              // Any other deadline before the close must be ticked first (AC-13).
              const end = Math.min(w.closesAt, nextDeadline(before) ?? w.closesAt);
              const at = w.opensAt + Math.floor(u * (end - w.opensAt));
              const r = apply(before, { type: 'slam', seat, card: slammable, at });
              if (!r.ok) throw new Error(`seed ${seed}: slammable claim rejected (${r.error})`);
            }
            if (move.type === 'slam') {
              expect(legalPlays(view(before, move.seat)).slammable).toBe(move.card);
            }
          });
        },
      ),
      { numRuns: 25 },
    );
  });
});

describe('simulate with Slam-In (spec 0009 AC-4)', () => {
  it('finishes 1000 seeded matches with every built twist, keeping every slam rule', () => {
    let slamWins = 0;
    let claims = 0;
    let heldDropped = 0;
    // Every built twist includes the bomb since #12, so the deck is 106 cards (spec 0011 AC-1).
    const marks = new Uint8Array(CARD_COUNT);
    for (let seed = 0; seed < 1000; seed++) {
      const seats = ([2, 3, 4] as const)[seed % 3] as 2 | 3 | 4;
      let winsThisWindow = 0;
      const onMove = (state: MatchState, move: Move, events: EngineEvent[]): void => {
        if (move.type === 'slam') claims += 1;
        for (const e of events) {
          if (e.type === 'slamWindowOpened') winsThisWindow = 0;
          if (e.type === 'slamWon') {
            slamWins += 1;
            winsThisWindow += 1;
            if (winsThisWindow > 1) throw new Error(`seed ${seed}: two slam wins in one window`);
          }
          if (e.type === 'heldMoveRejected') heldDropped += 1;
        }
        // Card conservation: every card exactly once across the hands and both piles.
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
        const w = state.slamWindow;
        if (w && w.claims.length > 0) {
          for (let seat = 0; seat < seats; seat++) {
            const mine = view(state, seat).slamWindow?.myClaim ?? null;
            const own = w.claims.find((c) => c.seat === seat) ?? null;
            if (JSON.stringify(mine) !== JSON.stringify(own)) {
              throw new Error(`seed ${seed}: seat ${seat}'s view shows a claim not its own`);
            }
          }
        }
      };
      // simulate throws on any rejected move.
      const { state: end } = simulate(setupFor(seed, seats), randomPolicy, { onMove });
      if (end.phase !== 'over') throw new Error(`seed ${seed} did not finish`);
    }
    // The random policy really slams, and slams really beat held moves.
    expect(claims).toBeGreaterThan(100);
    expect(slamWins).toBeGreaterThan(100);
    expect(heldDropped).toBeGreaterThan(0);
  }, 10_000);
});
