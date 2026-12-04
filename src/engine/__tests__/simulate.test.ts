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
import { chainNext, legalPlays, view } from '../view';
import { allCards } from './support/fixtures';

const DECK = Array.from({ length: 104 }, (_, i) => i);
type Mode = 'classic' | 'blitz';
/** Blitz here pins the #8 twists (spec 0007 AC-2), not `builtTwists()`, so it keeps its meaning. */
const BLITZ_TWISTS = { chains: true, meter: true };
const setupFor = (
  seed: number,
  seats: 2 | 3 | 4,
  mode: Mode = 'classic',
  characters?: (string | null)[],
): Setup => ({
  seed,
  rules: resolveRules('classic', mode === 'blitz' ? { seats, twists: BLITZ_TWISTS } : { seats }),
  ...(characters ? { characters } : {}),
});

/** Every state a seeded match passes through, from createMatch to the end. */
function statesOf(seed: number, seats: 2 | 3 | 4, mode: Mode = 'classic'): MatchState[] {
  const setup = setupFor(seed, seats, mode);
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
    expect(seat.meter).toBeGreaterThanOrEqual(0);
    expect(seat.meter).toBeLessThanOrEqual(s.rules.twists.meter ? s.rules.meterMax : 0);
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
const modeArb = fc.constantFrom<Mode>('classic', 'blitz');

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

  it('finishes 1000 seeded Blitz matches, conserving cards and bounding the meter after every move (spec 0007 AC-2)', () => {
    let chainPlays = 0;
    let fullMeters = 0;
    for (let seed = 0; seed < 1000; seed++) {
      const seats = ([2, 3, 4] as const)[seed % 3] as 2 | 3 | 4;
      const setup = setupFor(seed, seats, 'blitz');
      // simulate throws on any rejected move; the replay checks every state it passed through.
      const { state: end, moves } = simulate(setup, randomPolicy);
      if (end.phase !== 'over') throw new Error(`seed ${seed} did not finish`);
      let state = createMatch(setup).state;
      for (const move of moves) {
        const r = apply(state, move);
        if (!r.ok) throw new Error(`seed ${seed}: replay rejected ${move.type} (${r.error})`);
        state = r.state;
        if (move.type === 'play' && move.cards.length > 1) chainPlays += 1;
        let count = state.drawPile.length + state.discard.length;
        const seen = new Set([...state.drawPile, ...state.discard]);
        for (const seat of state.seats) {
          count += seat.hand.length;
          for (const id of seat.hand) seen.add(id);
          if (seat.meter < 0 || seat.meter > state.rules.meterMax) {
            throw new Error(`seed ${seed}: meter ${seat.meter} out of bounds`);
          }
          if (seat.meter === state.rules.meterMax) fullMeters += 1;
        }
        if (count !== DECK.length || seen.size !== DECK.length) {
          throw new Error(`seed ${seed}: cards not conserved after ${move.type}`);
        }
      }
    }
    // The random policy really chains and really fills meters.
    expect(chainPlays).toBeGreaterThan(1000);
    expect(fullMeters).toBeGreaterThan(0);
  }, 10_000);

  it('fires powers in seeded Blitz matches where every seat has a character', () => {
    let fired = 0;
    for (let seed = 0; seed < 200; seed++) {
      const seats = ([2, 3, 4] as const)[seed % 3] as 2 | 3 | 4;
      const characters = Array.from({ length: seats }, () => 'test');
      const { state, events } = simulate(setupFor(seed, seats, 'blitz', characters), randomPolicy);
      expect(state.phase).toBe('over');
      fired += events.filter((e) => e.type === 'powerFired').length;
    }
    expect(fired).toBeGreaterThan(0);
  });

  it('throws when the policy sends an illegal move', () => {
    expect(() =>
      simulate(setupFor(1, 2), (v) => ({ type: 'play', seat: v.seat, cards: [999] })),
    ).toThrow(/apply rejected/);
  });
});

describe('properties', () => {
  it('replaying the same seed and moves gives deep equal states and events (AC-3)', () => {
    fc.assert(
      fc.property(seedArb, seatsArb, modeArb, (seed, seats, mode) => {
        const setup = setupFor(seed, seats, mode);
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
      fc.property(seedArb, seatsArb, modeArb, (seed, seats, mode) => {
        let lastNow = 0;
        for (const s of statesOf(seed, seats, mode)) {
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
        modeArb,
        fc.double({ min: 0, max: 1, noNaN: true, maxExcluded: true }),
        fc.integer(),
        (seed, seats, mode, pick, salt) => {
          const states = statesOf(seed, seats, mode);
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
      fc.property(seedArb, seatsArb, modeArb, (seed, seats, mode) => {
        for (const s of statesOf(seed, seats, mode)) {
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
      fc.property(seedArb, seatsArb, modeArb, (seed, seats, mode) => {
        const states = statesOf(seed, seats, mode);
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

  it('chainNext reports exactly the chain plays apply accepts, for every seat (AC-18, spec 0007 AC-1)', () => {
    /** Checks every one card extension of `chain`, then walks the accepted ones further. */
    const walk = (s: MatchState, seat: number, chain: number[], hand: number[]): number => {
      const next = new Set(chainNext(view(s, seat), chain));
      let checked = 0;
      for (const card of hand) {
        if (chain.includes(card)) continue;
        const cards = [...chain, card];
        const accepted = apply(s, { type: 'play', seat, cards, at: s.now }).ok;
        expect(accepted).toBe(next.has(card));
        checked += 1;
        if (accepted) checked += walk(s, seat, cards, hand);
      }
      return checked;
    };
    let chainsSeen = 0;
    fc.assert(
      fc.property(seedArb, seatsArb, (seed, seats) => {
        const states = statesOf(seed, seats, 'blitz');
        for (let i = 0; i < states.length; i += 3) {
          const s = states[i] as MatchState;
          for (let seat = 0; seat < s.seats.length; seat++) {
            const hand = s.seats[seat]?.hand ?? [];
            for (const first of hand) {
              if (!legalPlays(view(s, seat)).playable.includes(first)) {
                expect(chainNext(view(s, seat), [first])).toEqual([]);
                continue;
              }
              chainsSeen += walk(s, seat, [first], hand);
            }
          }
        }
      }),
      { numRuns: 25 },
    );
    expect(chainsSeen).toBeGreaterThan(0);
  });
});
