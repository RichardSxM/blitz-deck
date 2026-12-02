// The classic rulebook (AC-4 to AC-11, AC-17). Each describe block names its rulebook line.

import { nextDeadline } from '../deadline';
import type { EngineEvent, MatchState } from '../types';
import { act, craft, eventTypes, num, ok, rejects, run, wild, wild4 } from './support/fixtures';

const findEvent = <T extends EngineEvent['type']>(events: EngineEvent[], type: T) =>
  events.find((e): e is Extract<EngineEvent, { type: T }> => e.type === type);

const hand = (s: MatchState, seat: number) => s.seats[seat]?.hand ?? [];

describe('Your turn: matching (AC-4)', () => {
  const s = () =>
    craft({
      hands: [
        [num('a', 5), num('b', 3), num('c', 7), wild(), wild4(), act('b', 'skip')],
        [num('d', 1), num('d', 2)],
      ],
      discard: [num('a', 3)],
      activeColor: 'a',
    });

  it('accepts the active color', () => {
    const r = ok(s(), { type: 'play', seat: 0, cards: [num('a', 5)], at: 0 });
    expect(r.state.discard.at(-1)).toBe(num('a', 5));
    expect(r.state.activeColor).toBe('a');
  });

  it('accepts the same face in another color and takes its color', () => {
    const r = ok(s(), { type: 'play', seat: 0, cards: [num('b', 3)], at: 0 });
    expect(r.state.activeColor).toBe('b');
  });

  it('accepts a Wild with a chosen color', () => {
    const r = ok(s(), { type: 'play', seat: 0, cards: [wild()], color: 'd', at: 0 });
    expect(r.state.activeColor).toBe('d');
    expect(findEvent(r.events, 'colorChosen')).toMatchObject({ seat: 0, color: 'd' });
  });

  it('accepts a Wild +4 at any time', () => {
    ok(s(), { type: 'play', seat: 0, cards: [wild4()], color: 'c', at: 0 });
  });

  it('rejects a card that matches neither color nor face (NO_MATCH)', () => {
    rejects(s(), { type: 'play', seat: 0, cards: [num('c', 7)], at: 0 }, 'NO_MATCH');
    rejects(s(), { type: 'play', seat: 0, cards: [act('b', 'skip')], at: 0 }, 'NO_MATCH');
  });

  it('requires a color on a Wild and refuses one elsewhere', () => {
    rejects(s(), { type: 'play', seat: 0, cards: [wild()], at: 0 }, 'COLOR_REQUIRED');
    rejects(s(), { type: 'play', seat: 0, cards: [wild4()], at: 0 }, 'COLOR_REQUIRED');
    rejects(
      s(),
      { type: 'play', seat: 0, cards: [wild()], color: 'x' as 'a', at: 0 },
      'COLOR_REQUIRED',
    );
    rejects(
      s(),
      { type: 'play', seat: 0, cards: [num('a', 5)], color: 'b', at: 0 },
      'COLOR_NOT_ALLOWED',
    );
  });

  it('validates the play in the fixed order', () => {
    rejects(s(), { type: 'play', seat: 1, cards: [num('d', 1)], at: 0 }, 'NOT_YOUR_TURN');
    rejects(s(), { type: 'play', seat: 0, cards: [], at: 0 }, 'BAD_CHAIN');
    rejects(
      s(),
      { type: 'play', seat: 0, cards: [num('a', 5), num('a', 5)], at: 0 },
      'DUPLICATE_CARD',
    );
    rejects(s(), { type: 'play', seat: 0, cards: [num('d', 1)], at: 0 }, 'CARD_NOT_IN_HAND');
    rejects(s(), { type: 'play', seat: 0, cards: [12345], at: 0 }, 'CARD_NOT_IN_HAND');
  });

  it('passes the turn to the next seat and waits for settle', () => {
    const r = ok(s(), { type: 'play', seat: 0, cards: [num('a', 5)], at: 0 });
    expect(r.state.current).toBe(1);
    expect(r.state.turn.stage).toBe('awaitingSettle');
    expect(r.state.turnCount).toBe(2);
    expect(eventTypes(r.events)).toEqual(['cardsPlayed', 'turnStarted']);
  });
});

describe('Action cards (AC-5)', () => {
  const three = (top: number, h0: number[], direction: 1 | -1 = 1) =>
    craft({
      hands: [h0, [num('d', 1), num('d', 2)], [num('d', 3), num('d', 4)]],
      discard: [top],
      activeColor: 'a',
      direction,
    });

  it('Skip makes the next seat lose its turn', () => {
    const r = ok(three(num('a', 3), [act('a', 'skip'), num('c', 1)]), {
      type: 'play',
      seat: 0,
      cards: [act('a', 'skip')],
      at: 0,
    });
    expect(r.state.current).toBe(2);
    expect(findEvent(r.events, 'turnSkipped')).toMatchObject({ seat: 1 });
  });

  it('Skip with 2 seats lands back on the player', () => {
    const s = craft({
      hands: [
        [act('a', 'skip'), num('c', 1)],
        [num('d', 1), num('d', 2)],
      ],
      discard: [num('a', 3)],
    });
    const r = ok(s, { type: 'play', seat: 0, cards: [act('a', 'skip')], at: 0 });
    expect(r.state.current).toBe(0);
  });

  it('Reverse flips the direction with 3 or more seats', () => {
    const r = ok(three(num('a', 3), [act('a', 'reverse'), num('c', 1)]), {
      type: 'play',
      seat: 0,
      cards: [act('a', 'reverse')],
      at: 0,
    });
    expect(r.state.direction).toBe(-1);
    expect(r.state.current).toBe(2);
    expect(findEvent(r.events, 'directionReversed')).toMatchObject({ direction: -1 });
  });

  it('Reverse with 2 seats acts as Skip and keeps the direction', () => {
    const s = craft({
      hands: [
        [act('a', 'reverse'), num('c', 1)],
        [num('d', 1), num('d', 2)],
      ],
      discard: [num('a', 3)],
    });
    const r = ok(s, { type: 'play', seat: 0, cards: [act('a', 'reverse')], at: 0 });
    expect(r.state.direction).toBe(1);
    expect(r.state.current).toBe(0);
    expect(findEvent(r.events, 'turnSkipped')).toMatchObject({ seat: 1 });
  });

  it('turn order wraps backwards after a Reverse', () => {
    const r = ok(three(num('a', 3), [act('a', 'skip'), num('c', 1)], -1), {
      type: 'play',
      seat: 0,
      cards: [act('a', 'skip')],
      at: 0,
    });
    expect(r.state.current).toBe(1);
    expect(findEvent(r.events, 'turnSkipped')).toMatchObject({ seat: 2 });
  });

  it('Draw 2 aims 2 cards at the next seat', () => {
    const r = ok(three(num('a', 3), [act('a', 'draw2'), num('c', 1)]), {
      type: 'play',
      seat: 0,
      cards: [act('a', 'draw2')],
      at: 0,
    });
    expect(r.state.penalty).toEqual({ amount: 2 });
    expect(r.state.current).toBe(1);
    expect(findEvent(r.events, 'penaltyStacked')).toMatchObject({ seat: 0, amount: 2, target: 1 });
  });

  it('Draw 2 aims backwards when play runs in reverse', () => {
    // covers: AC-5 (the penalty target is the next seat in the current direction)
    const r = ok(three(num('a', 3), [act('a', 'draw2'), num('c', 1)], -1), {
      type: 'play',
      seat: 0,
      cards: [act('a', 'draw2')],
      at: 0,
    });
    expect(r.state.current).toBe(2);
    expect(findEvent(r.events, 'penaltyStacked')).toMatchObject({ amount: 2, target: 2 });
  });

  it('Wild +4 sets the color and aims 4 cards', () => {
    const r = ok(three(num('a', 3), [wild4(), num('c', 1)]), {
      type: 'play',
      seat: 0,
      cards: [wild4()],
      color: 'b',
      at: 0,
    });
    expect(r.state.activeColor).toBe('b');
    expect(r.state.penalty).toEqual({ amount: 4 });
  });
});

describe('Penalties stack (AC-6)', () => {
  it('Draw 2, Draw 2, Wild +4 around 3 seats, then taken as 8 cards', () => {
    const s = craft({
      hands: [
        [act('a', 'draw2'), num('c', 1), num('c', 2)],
        [act('b', 'draw2'), num('d', 1)],
        [wild4(), num('d', 3)],
      ],
      discard: [num('a', 3)],
      drawPile: Array.from({ length: 20 }, (_, i) => num(i % 2 ? 'b' : 'c', (i % 9) + 1, 1)),
    });
    const { state, events } = run(s, [
      { type: 'play', seat: 0, cards: [act('a', 'draw2')], at: 0 },
      { type: 'settle', at: 0 },
      { type: 'play', seat: 1, cards: [act('b', 'draw2')], at: 100 },
      { type: 'settle', at: 100 },
      { type: 'play', seat: 2, cards: [wild4()], color: 'c', at: 200 },
      { type: 'settle', at: 200 },
    ]);
    expect(state.penalty).toEqual({ amount: 8 });
    expect(state.current).toBe(0);
    expect(state.seats[1]?.stats.stacksPassed).toBe(1);
    expect(state.seats[2]?.stats.stacksPassed).toBe(1);

    // Seat 0 can't answer with a number: its only way out is to take the stack.
    rejects(state, { type: 'play', seat: 0, cards: [num('c', 1)], at: 300 }, 'MUST_ANSWER_PENALTY');
    const taken = ok(state, { type: 'draw', seat: 0, at: 300 });
    expect(hand(taken.state, 0)).toHaveLength(2 + 8);
    expect(taken.state.penalty).toBeNull();
    expect(taken.state.current).toBe(1);
    expect(findEvent(taken.events, 'penaltyTaken')).toMatchObject({ seat: 0, amount: 8, drawn: 8 });
    expect(taken.events.filter((e) => e.type === 'cardDrawn')).toHaveLength(8);
    expect(eventTypes(events)).toContain('penaltyStacked');
  });

  it('never allows Draw 2 on a Wild +4, even in the active color', () => {
    const s = craft({
      hands: [
        [act('a', 'draw2'), wild4(1), num('c', 1)],
        [num('d', 1), num('d', 2)],
      ],
      discard: [num('a', 3), wild4()],
      activeColor: 'a',
      penalty: 4,
    });
    rejects(s, { type: 'play', seat: 0, cards: [act('a', 'draw2')], at: 0 }, 'MUST_ANSWER_PENALTY');
    const r = ok(s, { type: 'play', seat: 0, cards: [wild4(1)], color: 'b', at: 0 });
    expect(r.state.penalty).toEqual({ amount: 8 });
  });

  it('a Wild +4 answers a Draw 2 stack', () => {
    const s = craft({
      hands: [
        [wild4(), num('c', 1)],
        [num('d', 1), num('d', 2)],
      ],
      discard: [num('a', 3), act('a', 'draw2')],
      penalty: 2,
    });
    const r = ok(s, { type: 'play', seat: 0, cards: [wild4()], color: 'b', at: 0 });
    expect(r.state.penalty).toEqual({ amount: 6 });
  });

  it('a plain Wild cannot answer a stack', () => {
    const s = craft({
      hands: [
        [wild(), num('c', 1)],
        [num('d', 1), num('d', 2)],
      ],
      discard: [num('a', 3), act('a', 'draw2')],
      penalty: 2,
    });
    rejects(
      s,
      { type: 'play', seat: 0, cards: [wild()], color: 'b', at: 0 },
      'MUST_ANSWER_PENALTY',
    );
  });

  it('takes what exists when the piles run out', () => {
    const s = craft({
      hands: [
        [num('c', 1), num('c', 2)],
        [num('d', 1), num('d', 2)],
      ],
      discard: [act('a', 'draw2')],
      drawPile: [num('b', 9)],
      penalty: 2,
    });
    const r = ok(s, { type: 'draw', seat: 0, at: 0 });
    expect(hand(r.state, 0)).toHaveLength(3);
    expect(findEvent(r.events, 'drawSkipped')).toMatchObject({ seat: 0, missing: 1 });
    expect(findEvent(r.events, 'penaltyTaken')).toMatchObject({ amount: 2, drawn: 1 });
    expect(r.state.current).toBe(1);
  });
});

describe('Drawing (AC-7)', () => {
  const s = (drawTop: number) =>
    craft({
      hands: [
        [num('a', 5), num('c', 7)],
        [num('d', 1), num('d', 2)],
      ],
      discard: [num('a', 3)],
      drawPile: [num('b', 8), drawTop],
    });

  it('draws 1 even while holding a playable card; an unplayable draw ends the turn', () => {
    const r = ok(s(num('c', 9)), { type: 'draw', seat: 0, at: 0 });
    expect(hand(r.state, 0)).toContain(num('c', 9));
    expect(r.state.current).toBe(1);
    expect(r.state.turn.stage).toBe('awaitingSettle');
    expect(findEvent(r.events, 'cardDrawn')).toMatchObject({ seat: 0, card: num('c', 9) });
  });

  it('a playable draw waits for settle, then offers play or keep on the same seat', () => {
    const drawn = ok(s(num('a', 9)), { type: 'draw', seat: 0, at: 0 }).state;
    expect(drawn.current).toBe(0);
    expect(drawn.turn).toMatchObject({ stage: 'awaitingSettle', after: 'drawnDecision' });
    const deciding = ok(drawn, { type: 'settle', at: 0 }).state;
    expect(deciding.turn).toMatchObject({ stage: 'drawnDecision', drawnCard: num('a', 9) });

    rejects(deciding, { type: 'play', seat: 0, cards: [num('a', 5)], at: 10 }, 'NOT_DRAWN_CARD');
    // A non matching other card still gets NOT_DRAWN_CARD, not NO_MATCH (review 2026-12-02).
    rejects(deciding, { type: 'play', seat: 0, cards: [num('c', 7)], at: 10 }, 'NOT_DRAWN_CARD');
    rejects(deciding, { type: 'draw', seat: 0, at: 10 }, 'NOT_DRAWN_CARD');
    const played = ok(deciding, { type: 'play', seat: 0, cards: [num('a', 9)], at: 10 }).state;
    expect(played.discard.at(-1)).toBe(num('a', 9));
    expect(played.current).toBe(1);

    const kept = ok(deciding, { type: 'keep', seat: 0, at: 10 }).state;
    expect(hand(kept, 0)).toContain(num('a', 9));
    expect(kept.current).toBe(1);
  });

  it('a drawn Wild may be played, but still needs a color', () => {
    // covers: AC-4, AC-7
    const deciding = run(s(wild(1)), [
      { type: 'draw', seat: 0, at: 0 },
      { type: 'settle', at: 0 },
    ]).state;
    expect(deciding.turn).toMatchObject({ stage: 'drawnDecision', drawnCard: wild(1) });
    rejects(deciding, { type: 'play', seat: 0, cards: [wild(1)], at: 10 }, 'COLOR_REQUIRED');
    const played = ok(deciding, { type: 'play', seat: 0, cards: [wild(1)], color: 'b', at: 10 });
    expect(played.state.activeColor).toBe('b');
    expect(played.state.current).toBe(1);
  });

  it('rejects keep without a drawn card (NOTHING_TO_KEEP)', () => {
    rejects(s(num('a', 9)), { type: 'keep', seat: 0, at: 0 }, 'NOTHING_TO_KEEP');
    rejects(s(num('a', 9)), { type: 'keep', seat: 1, at: 0 }, 'NOT_YOUR_TURN');
    rejects(s(num('a', 9)), { type: 'draw', seat: 1, at: 0 }, 'NOT_YOUR_TURN');
  });
});

describe('Safety net: empty draw pile (AC-8)', () => {
  it('reshuffles the discard pile minus its top', () => {
    const s = craft({
      hands: [
        [num('c', 7), num('c', 8)],
        [num('d', 1), num('d', 2)],
      ],
      discard: [num('b', 1), num('b', 2), num('b', 4), num('a', 3)],
      drawPile: [],
    });
    const r = ok(s, { type: 'draw', seat: 0, at: 0 });
    expect(r.state.discard).toEqual([num('a', 3)]);
    expect(r.state.drawPile).toHaveLength(2);
    expect(hand(r.state, 0)).toHaveLength(3);
    expect(findEvent(r.events, 'pileReshuffled')).toMatchObject({ count: 3 });
    expect(r.state.rng).not.toEqual(s.rng);
  });

  it('reshuffles in the middle of a penalty and keeps drawing', () => {
    // covers: AC-6, AC-8
    const s = craft({
      hands: [
        [num('c', 7), num('c', 8)],
        [num('d', 1), num('d', 2)],
      ],
      discard: [num('b', 1), num('b', 2), num('b', 4), act('a', 'draw2')],
      drawPile: [num('b', 9)],
      penalty: 4,
    });
    const r = ok(s, { type: 'draw', seat: 0, at: 0 });
    expect(hand(r.state, 0)).toHaveLength(6);
    expect(hand(r.state, 0)).toEqual(
      expect.arrayContaining([num('b', 9), num('b', 1), num('b', 2), num('b', 4)]),
    );
    expect(r.state.discard).toEqual([act('a', 'draw2')]);
    expect(r.state.drawPile).toEqual([]);
    expect(findEvent(r.events, 'pileReshuffled')).toMatchObject({ count: 3 });
    expect(findEvent(r.events, 'drawSkipped')).toBeUndefined();
    expect(findEvent(r.events, 'penaltyTaken')).toMatchObject({ amount: 4, drawn: 4 });
  });

  it('takes the reshuffle order from the match RNG', () => {
    // covers: AC-3, AC-8 (same seed, same new pile; another seed, another order)
    const pile = (seed: number) => {
      const s = craft({
        hands: [
          [num('c', 7), num('c', 8)],
          [num('d', 1), num('d', 2)],
        ],
        // Ten color b numbers under the top card (ids 20 to 29).
        discard: [...Array.from({ length: 10 }, (_, i) => 20 + i), num('a', 3)],
        drawPile: [],
        seed,
      });
      const after = ok(s, { type: 'draw', seat: 0, at: 0 }).state;
      // The rebuilt pile in order, with the card seat 0 just took from its top.
      return [...after.drawPile, ...hand(after, 0).slice(2)];
    };
    expect(pile(7)).toEqual(pile(7));
    expect(pile(7)).not.toEqual(pile(8));
    expect([...pile(8)].sort((x, y) => x - y)).toEqual([...pile(7)].sort((x, y) => x - y));
  });

  it('skips the draw and ends the turn when there is nothing to draw', () => {
    const s = craft({
      hands: [
        [num('c', 7), num('c', 8)],
        [num('d', 1), num('d', 2)],
      ],
      discard: [num('a', 3)],
      drawPile: [],
    });
    const r = ok(s, { type: 'draw', seat: 0, at: 0 });
    expect(hand(r.state, 0)).toHaveLength(2);
    expect(findEvent(r.events, 'drawSkipped')).toMatchObject({ seat: 0, missing: 1 });
    expect(r.state.current).toBe(1);
  });
});

describe('BLITZ! (AC-9)', () => {
  const s = () =>
    craft({
      hands: [
        [num('a', 5), num('c', 7)],
        [num('d', 1), act('a', 'draw2'), num('d', 2)],
      ],
      discard: [num('a', 3)],
    });

  it('is safe when armed on the play', () => {
    const r = ok(s(), { type: 'play', seat: 0, cards: [num('a', 5)], blitz: true, at: 0 });
    expect(r.state.seats[0]?.calledBlitz).toBe(true);
    expect(r.state.blitzWindows).toEqual([]);
    expect(findEvent(r.events, 'blitzCalled')).toMatchObject({ seat: 0 });
  });

  it('is safe when called at 1999 ms after the play settles', () => {
    const { state } = run(s(), [
      { type: 'play', seat: 0, cards: [num('a', 5)], at: 0 },
      { type: 'settle', at: 0 },
    ]);
    expect(state.blitzWindows).toEqual([{ seat: 0, deadline: 2000 }]);
    expect(nextDeadline(state)).toBe(2000);
    const called = ok(state, { type: 'callBlitz', seat: 0, at: 1999 });
    expect(called.state.blitzWindows).toEqual([]);
    expect(called.state.seats[0]?.calledBlitz).toBe(true);
    rejects(called.state, { type: 'callBlitz', seat: 0, at: 1999 }, 'ALREADY_CALLED');
  });

  it('draws 2 when not called by 2000 ms', () => {
    const { state } = run(s(), [
      { type: 'play', seat: 0, cards: [num('a', 5)], at: 0 },
      { type: 'settle', at: 0 },
    ]);
    rejects(state, { type: 'callBlitz', seat: 0, at: 2000 }, 'DEADLINE_PENDING');
    const missed = ok(state, { type: 'tick', at: 2000 });
    expect(hand(missed.state, 0)).toHaveLength(3);
    expect(missed.state.blitzWindows).toEqual([]);
    expect(missed.state.seats[0]?.stats.blitzMisses).toBe(1);
    expect(findEvent(missed.events, 'blitzMissed')).toMatchObject({ seat: 0, penalty: 2 });
    // A side effect: the turn and its stage are untouched.
    expect(missed.state.current).toBe(state.current);
    expect(missed.state.turn).toEqual(state.turn);
  });

  it('may be called while the play is still waiting for settle', () => {
    const played = ok(s(), { type: 'play', seat: 0, cards: [num('a', 5)], at: 0 }).state;
    expect(played.blitzWindows).toEqual([{ seat: 0, deadline: null }]);
    const called = ok(played, { type: 'callBlitz', seat: 0, at: 0 });
    expect(called.state.blitzWindows).toEqual([]);
  });

  it('is cancelled when the hand grows before the deadline', () => {
    const { state } = run(s(), [
      { type: 'play', seat: 0, cards: [num('a', 5)], at: 0 },
      { type: 'settle', at: 0 },
      { type: 'play', seat: 1, cards: [act('a', 'draw2')], at: 500 },
      { type: 'settle', at: 500 },
      { type: 'draw', seat: 0, at: 1000 },
    ]);
    expect(state.blitzWindows).toEqual([]);
    expect(hand(state, 0)).toHaveLength(3);
    expect(nextDeadline(state)).toBe(1_800_000);
  });

  it('clears a called BLITZ! once the hand grows again', () => {
    // covers: AC-9 (calledBlitz holds only while the hand has exactly 1 card)
    const { state } = run(s(), [
      { type: 'play', seat: 0, cards: [num('a', 5)], blitz: true, at: 0 },
      { type: 'settle', at: 0 },
      { type: 'play', seat: 1, cards: [act('a', 'draw2')], at: 100 },
      { type: 'settle', at: 100 },
      { type: 'draw', seat: 0, at: 200 },
    ]);
    expect(hand(state, 0)).toHaveLength(3);
    expect(state.seats[0]?.calledBlitz).toBe(false);
  });

  it('misses windows due at the same tick in seat order from the current seat', () => {
    // covers: AC-9 (fixed deadline order: BLITZ! windows from the current seat)
    const s = craft({
      hands: [
        [act('a', 'skip'), num('c', 8)],
        [num('d', 1), num('d', 2)],
        [num('d', 3), num('d', 4)],
        [num('a', 5), num('c', 7)],
      ],
      discard: [num('a', 3)],
      drawPile: [num('b', 1), num('b', 2), num('b', 3), num('b', 4)],
      current: 3,
    });
    const { state } = run(s, [
      { type: 'play', seat: 3, cards: [num('a', 5)], at: 0 },
      { type: 'settle', at: 0 },
      { type: 'play', seat: 0, cards: [act('a', 'skip')], at: 0 },
      { type: 'settle', at: 0 },
    ]);
    expect(state.current).toBe(2);
    expect(state.blitzWindows).toEqual(
      expect.arrayContaining([
        { seat: 3, deadline: 2000 },
        { seat: 0, deadline: 2000 },
      ]),
    );
    const missed = ok(state, { type: 'tick', at: 2000 });
    const order = missed.events.filter((e) => e.type === 'blitzMissed').map((e) => e.seat);
    expect(order).toEqual([3, 0]);
    // Seat 3 is penalized first, so it takes the top two cards of the pile.
    expect(hand(missed.state, 3)).toEqual([num('c', 7), num('b', 4), num('b', 3)]);
    expect(hand(missed.state, 0)).toEqual([num('c', 8), num('b', 2), num('b', 1)]);
  });

  it('rejects a call without exactly 1 card (NOT_ONE_CARD)', () => {
    rejects(s(), { type: 'callBlitz', seat: 1, at: 0 }, 'NOT_ONE_CARD');
  });

  it('ignores, not rejects, a blitz flag on a play that leaves 2 cards', () => {
    const s = craft({
      hands: [
        [num('a', 5), num('c', 7), num('c', 8)],
        [num('d', 1), num('d', 2)],
      ],
      discard: [num('a', 3)],
    });
    const r = ok(s, { type: 'play', seat: 0, cards: [num('a', 5)], blitz: true, at: 0 });
    expect(r.state.seats[0]?.calledBlitz).toBe(false);
    expect(findEvent(r.events, 'blitzCalled')).toBeUndefined();
  });
});

describe('Winning (AC-10)', () => {
  it('ends the match when a seat empties its hand', () => {
    const s = craft({
      hands: [[num('a', 5)], [num('d', 1), num('d', 2)]],
      discard: [num('a', 3)],
    });
    const r = ok(s, { type: 'play', seat: 0, cards: [num('a', 5)], at: 0 });
    expect(r.state.phase).toBe('over');
    expect(r.state.result?.[0]).toEqual({ seat: 0, place: 1, cardsLeft: 0, handPoints: 0 });
    expect(nextDeadline(r.state)).toBeNull();
    expect(findEvent(r.events, 'matchOver')).toMatchObject({ reason: 'out' });
  });

  it('the last card effect still applies: a final Draw 2 is drawn at once', () => {
    const s = craft({
      hands: [[act('a', 'draw2')], [num('d', 1), num('d', 2)], [num('d', 3)]],
      discard: [num('a', 3)],
    });
    const r = ok(s, { type: 'play', seat: 0, cards: [act('a', 'draw2')], at: 0 });
    expect(hand(r.state, 1)).toHaveLength(4);
    expect(r.state.penalty).toBeNull();
    expect(findEvent(r.events, 'penaltyTaken')).toMatchObject({ seat: 1, amount: 2 });
    expect(r.state.result?.map((p) => p.seat)).toEqual([0, 2, 1]);
  });

  it('a final Wild +4 on a stack sets the color and the next seat draws the whole stack', () => {
    // covers: AC-6, AC-10 (the stack is drawn at once, with no chance to answer it)
    const s = craft({
      hands: [[wild4()], [wild4(1), num('d', 2)], [num('d', 3)]],
      discard: [num('a', 3), act('a', 'draw2')],
      penalty: 2,
    });
    const r = ok(s, { type: 'play', seat: 0, cards: [wild4()], color: 'c', at: 0 });
    expect(r.state.phase).toBe('over');
    expect(r.state.activeColor).toBe('c');
    expect(hand(r.state, 1)).toHaveLength(2 + 6);
    expect(r.state.seats[0]?.stats.stacksPassed).toBe(1);
    expect(findEvent(r.events, 'penaltyTaken')).toMatchObject({ seat: 1, amount: 6, drawn: 6 });
    expect(eventTypes(r.events).at(-1)).toBe('matchOver');
  });

  it('ranks by fewest cards, then hand points, with shared places (1, 2, 2, 4)', () => {
    const s = craft({
      hands: [[num('a', 5)], [num('b', 5)], [num('c', 5)], [num('d', 1), num('d', 2)]],
      discard: [num('a', 3)],
    });
    const r = ok(s, { type: 'play', seat: 0, cards: [num('a', 5)], blitz: true, at: 0 });
    expect(r.state.result).toEqual([
      { seat: 0, place: 1, cardsLeft: 0, handPoints: 0 },
      { seat: 1, place: 2, cardsLeft: 1, handPoints: 5 },
      { seat: 2, place: 2, cardsLeft: 1, handPoints: 5 },
      { seat: 3, place: 4, cardsLeft: 2, handPoints: 3 },
    ]);
  });

  it('breaks a card count tie by lower hand points', () => {
    const s = craft({
      hands: [[num('a', 5)], [wild(), num('b', 1)], [num('c', 9), num('c', 8)]],
      discard: [num('a', 3)],
    });
    const r = ok(s, { type: 'play', seat: 0, cards: [num('a', 5)], at: 0 });
    expect(r.state.result?.map((p) => [p.seat, p.place])).toEqual([
      [0, 1],
      [2, 2],
      [1, 3],
    ]);
  });
});

describe('Safety net: stall guard (AC-11)', () => {
  it('ends the match when turnCount reaches turnCap', () => {
    const s = craft({
      hands: [
        [num('a', 5), num('c', 1)],
        [num('d', 1), num('d', 2)],
      ],
      discard: [num('a', 3)],
      turnCount: 1999,
    });
    const r = ok(s, { type: 'play', seat: 0, cards: [num('a', 5)], at: 0 });
    expect(r.state.turnCount).toBe(2000);
    expect(r.state.phase).toBe('over');
    expect(findEvent(r.events, 'matchOver')).toMatchObject({ reason: 'turnCap' });
    expect(r.state.result?.map((p) => p.place)).toEqual([1, 2]);
  });
});

describe('Stats (AC-17)', () => {
  it('counts plays, stacks passed and missed calls, and reports them in matchOver', () => {
    const s = craft({
      hands: [
        [act('a', 'draw2'), num('b', 7)],
        [act('b', 'draw2'), num('b', 9), num('c', 2)],
      ],
      discard: [num('a', 3)],
    });
    const { state, events } = run(s, [
      { type: 'play', seat: 0, cards: [act('a', 'draw2')], at: 0 },
      { type: 'settle', at: 0 },
      { type: 'play', seat: 1, cards: [act('b', 'draw2')], at: 100 },
      { type: 'settle', at: 100 },
      { type: 'tick', at: 2000 },
      { type: 'draw', seat: 0, at: 2100 },
      { type: 'settle', at: 2100 },
      { type: 'play', seat: 1, cards: [num('b', 9)], at: 2200 },
      { type: 'settle', at: 2200 },
      { type: 'tick', at: 4200 },
    ]);
    const s0 = state.seats[0]?.stats;
    const s1 = state.seats[1]?.stats;
    expect(s0).toMatchObject({ cardsPlayed: 1, longestChain: 1, blitzMisses: 1, stacksPassed: 0 });
    expect(s1).toMatchObject({ cardsPlayed: 2, stacksPassed: 1, blitzMisses: 1 });
    const end = ok(state, { type: 'tick', at: 1_800_000 });
    const over = findEvent(end.events, 'matchOver');
    expect(over?.stats).toEqual(end.state.seats.map((seat) => seat.stats));
    expect(eventTypes(events)).toContain('blitzMissed');
  });
});
