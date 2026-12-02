// Headless simulation (AC-15) and the property suite over seeded matches:
// conservation (AC-2), determinism (AC-3), unchanged state on error (AC-12),
// no hidden information in views (AC-14), and hints agreeing with apply (AC-18).

import * as fc from 'fast-check';

import { apply } from '../apply';
import { cardOf, needsColor } from '../cards';
import { createMatch } from '../create';
import { nextDeadline } from '../deadline';
import { resolveRules } from '../ruleset';
import { randomPolicy, simulate } from '../simulate';
import type { MatchState, Move, Setup } from '../types';
import { legalPlays, view } from '../view';
import { allCards } from './support/fixtures';

const DECK = Array.from({ length: 104 }, (_, i) => i);
const setupFor = (seed: number, seats: 2 | 3 | 4): Setup => ({
  seed,
  rules: resolveRules('classic', { seats }),
});

/** Every state a seeded match passes through, from createMatch to the end. */
function statesOf(seed: number, seats: 2 | 3 | 4): MatchState[] {
  const setup = setupFor(seed, seats);
  const { moves } = simulate(setup, randomPolicy);
  let state = createMatch(setup).state;
  const states = [state];
  for (const move of moves) {
    const r = apply(state, move);
    if (!r.ok) throw new Error(`replay rejected ${move.type}: ${r.error}`);
    state = r.state;
    states.push(state);
  }
  return states;
}

function checkInvariants(s: MatchState): void {
  expect(allCards(s)).toEqual(DECK);
  expect(s.discard.length).toBeGreaterThan(0);
  if (s.penalty) expect(s.penalty.amount).toBeGreaterThan(0);
  for (const seat of s.seats) {
    if (seat.calledBlitz) expect(seat.hand).toHaveLength(1);
    expect(seat.meter).toBe(0);
  }
  for (const w of s.blitzWindows) {
    expect(s.seats[w.seat]?.hand).toHaveLength(1);
    expect(s.seats[w.seat]?.calledBlitz).toBe(false);
  }
  expect(s.slamWindow).toBeNull();
  expect(s.heldMove).toBeNull();
  expect(s.bomb).toBeNull();
  if (s.turn.stage === 'drawnDecision' || s.turn.after === 'drawnDecision') {
    expect(s.seats[s.current]?.hand).toContain(s.turn.drawnCard);
  }
  if (s.phase === 'over') {
    expect(s.result).not.toBeNull();
    expect(nextDeadline(s)).toBeNull();
    expect(s.blitzWindows).toEqual([]);
  }
}

const seedArb = fc.integer({ min: 0, max: 0xffff_ffff });
const seatsArb = fc.constantFrom<2 | 3 | 4>(2, 3, 4);

describe('simulate (AC-15)', () => {
  it('finishes 1000 seeded classic matches with 2, 3 and 4 seats', () => {
    const reasons: Record<string, number> = {};
    let blitzMisses = 0;
    let reshuffles = 0;
    for (let seed = 0; seed < 1000; seed++) {
      const seats = ([2, 3, 4] as const)[seed % 3] as 2 | 3 | 4;
      const { state, events } = simulate(setupFor(seed, seats), randomPolicy);
      expect(state.phase).toBe('over');
      const over = events.at(-1);
      if (over?.type !== 'matchOver') throw new Error('the last event must be matchOver');
      reasons[over.reason] = (reasons[over.reason] ?? 0) + 1;
      blitzMisses += events.filter((e) => e.type === 'blitzMissed').length;
      reshuffles += events.filter((e) => e.type === 'pileReshuffled').length;
    }
    expect(reasons.out).toBeGreaterThan(900);
    // The random policy exercises missed calls and the reshuffle safety net.
    expect(blitzMisses).toBeGreaterThan(0);
    expect(reshuffles).toBeGreaterThan(0);
  }, 10_000);

  it('throws when the policy sends an illegal move', () => {
    expect(() =>
      simulate(setupFor(1, 2), (v) => ({ type: 'play', seat: v.seat, cards: [999] })),
    ).toThrow(/apply rejected/);
  });
});

describe('properties', () => {
  it('replaying the same seed and moves gives deep equal states and events (AC-3)', () => {
    fc.assert(
      fc.property(seedArb, seatsArb, (seed, seats) => {
        const setup = setupFor(seed, seats);
        const first = simulate(setup, randomPolicy);
        const again = simulate(setup, randomPolicy);
        expect(again).toEqual(first);

        const created = createMatch(setup);
        let state = created.state;
        const events = [...created.events];
        for (const move of first.moves) {
          const r = apply(state, move);
          if (!r.ok) throw new Error(r.error);
          state = r.state;
          events.push(...r.events);
        }
        expect(state).toEqual(first.state);
        expect(events).toEqual(first.events);
      }),
      { numRuns: 30 },
    );
  });

  it('keeps every card in exactly one place, and the invariants, after every move (AC-2)', () => {
    fc.assert(
      fc.property(seedArb, seatsArb, (seed, seats) => {
        let lastNow = 0;
        for (const s of statesOf(seed, seats)) {
          checkInvariants(s);
          expect(s.now).toBeGreaterThanOrEqual(lastNow);
          lastNow = s.now;
        }
      }),
      { numRuns: 25 },
    );
  });

  const moveArb = (s: MatchState): fc.Arbitrary<Move> => {
    const seat = fc.integer({ min: -1, max: s.seats.length });
    const card = fc.oneof(fc.integer({ min: 0, max: 105 }), fc.constant(-3), fc.constant(500));
    const at = fc.oneof(
      fc.constant(s.now),
      fc.integer({ min: Math.max(0, s.now - 1000), max: s.now + 3000 }),
      fc.constant(nextDeadline(s) ?? 0),
    );
    const color = fc.constantFrom('a', 'b', 'c', 'd', undefined, 'z');
    return fc.oneof(
      fc.record({
        type: fc.constant('play' as const),
        seat,
        cards: fc.array(card, { maxLength: 3 }),
        color,
        blitz: fc.boolean(),
        at,
      }) as fc.Arbitrary<Move>,
      fc.record({
        type: fc.constantFrom('draw' as const, 'keep' as const, 'callBlitz' as const),
        seat,
        at,
      }),
      fc.record({ type: fc.constantFrom('slam' as const), seat, card, at }),
      fc.record({ type: fc.constant('firePower' as const), seat, at }),
      fc.record({ type: fc.constantFrom('settle' as const, 'tick' as const), at }),
    );
  };

  it('a rejected move returns the same, untouched state; an accepted one keeps the invariants (AC-12)', () => {
    fc.assert(
      fc.property(
        seedArb,
        seatsArb,
        fc.double({ min: 0, max: 1, noNaN: true, maxExcluded: true }),
        fc.integer(),
        (seed, seats, pick, salt) => {
          const states = statesOf(seed, seats);
          const s = states[Math.floor(pick * states.length)] as MatchState;
          const moves = fc.sample(moveArb(s), { numRuns: 25, seed: salt });
          for (const move of moves) {
            const before = JSON.stringify(s);
            const r = apply(s, move);
            expect(JSON.stringify(s)).toBe(before);
            if (r.ok) {
              checkInvariants(r.state);
              expect(r.state.now).toBeGreaterThanOrEqual(s.now);
            } else {
              expect(r.state).toBe(s);
              expect(r.state.rng).toEqual(JSON.parse(before).rng);
            }
          }
        },
      ),
      { numRuns: 60 },
    );
  });

  it("a view never shows another seat's cards, the draw pile, the RNG or claims (AC-14)", () => {
    fc.assert(
      fc.property(seedArb, seatsArb, (seed, seats) => {
        for (const s of statesOf(seed, seats)) {
          for (let seat = 0; seat < s.seats.length; seat++) {
            const v = view(s, seat);
            const hidden = new Set([
              ...s.drawPile,
              ...s.seats.flatMap((other, i) => (i === seat ? [] : other.hand)),
            ]);
            expect(v.hand).toEqual(s.seats[seat]?.hand);
            if (v.drawnCard !== null) expect(v.hand).toContain(v.drawnCard);
            expect(hidden.has(v.topCard)).toBe(false);
            const json = JSON.stringify(v);
            for (const key of [
              '"rng"',
              '"drawPile"',
              '"claims"',
              '"seed"',
              '"hand":[',
              '"after"',
            ]) {
              const count = json.split(key).length - 1;
              expect(count).toBe(key === '"hand":[' ? 1 : 0);
            }
          }
        }
      }),
      { numRuns: 15 },
    );
  });

  it('legalPlays reports exactly the single plays apply accepts, for every seat (AC-18)', () => {
    fc.assert(
      fc.property(seedArb, seatsArb, (seed, seats) => {
        const states = statesOf(seed, seats);
        for (let i = 0; i < states.length; i += 3) {
          const s = states[i] as MatchState;
          for (let seat = 0; seat < s.seats.length; seat++) {
            const playable = new Set(legalPlays(view(s, seat)).playable);
            for (const card of s.seats[seat]?.hand ?? []) {
              const move: Move = { type: 'play', seat, cards: [card], at: s.now };
              if (needsColor(cardOf(card))) move.color = 'c';
              expect(apply(s, move).ok).toBe(playable.has(card));
            }
          }
        }
      }),
      { numRuns: 25 },
    );
  });
});
