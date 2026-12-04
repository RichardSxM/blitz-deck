// Combo chains (spec 0002 AC-19, AC-18 for chainNext; spec 0007 AC-1). Runs, sets, action
// sets, the validation order for plays of 2 or more cards, and the chain hints.

import { cardOf } from '../cards';
import type { CardId, EngineEvent, MatchState } from '../types';
import { chainNext, view } from '../view';
import {
  act,
  craft,
  eventTypes,
  num,
  ok,
  rejects,
  wild,
  type CraftOptions,
} from './support/fixtures';

const CHAINS = { twists: { chains: true } };
const BOMB: CardId = 104;

const chainState = (o: Omit<CraftOptions, 'rules'>): MatchState => craft({ ...o, rules: CHAINS });

const ofType = <T extends EngineEvent['type']>(events: EngineEvent[], type: T) =>
  events.filter((e): e is Extract<EngineEvent, { type: T }> => e.type === type);

const play = (cards: CardId[], extra: { blitz?: boolean; color?: 'a' } = {}) => ({
  type: 'play' as const,
  seat: 0,
  cards,
  at: 0,
  ...extra,
});

describe('runs (AC-19)', () => {
  const s = () =>
    chainState({
      hands: [
        [
          num('a', 5),
          num('a', 6),
          num('a', 7),
          num('a', 9),
          num('a', 1),
          num('b', 6),
          num('a', 5, 1),
        ],
        [num('d', 1), num('d', 2)],
      ],
      discard: [num('a', 3)],
      activeColor: 'a',
    });

  it('plays a run going up in the order sent, the last card on top', () => {
    const r = ok(s(), play([num('a', 5), num('a', 6), num('a', 7)]));
    expect(r.state.discard.slice(-3)).toEqual([num('a', 5), num('a', 6), num('a', 7)]);
    expect(r.state.activeColor).toBe('a');
    expect(ofType(r.events, 'cardsPlayed')[0]?.cards).toEqual([
      num('a', 5),
      num('a', 6),
      num('a', 7),
    ]);
    expect(r.state.current).toBe(1);
    expect(r.state.seats[0]?.stats).toMatchObject({ cardsPlayed: 3, chains: 1, longestChain: 3 });
  });

  it('plays a run going down', () => {
    const r = ok(s(), play([num('a', 7), num('a', 6), num('a', 5)]));
    expect(r.state.discard.at(-1)).toBe(num('a', 5));
  });

  it('starts a run on a face match in another color and takes the run color', () => {
    const state = chainState({
      hands: [[num('a', 5), num('a', 6), num('c', 9)], [num('d', 1)]],
      discard: [num('b', 5)],
      activeColor: 'b',
    });
    const r = ok(state, play([num('a', 5), num('a', 6)]));
    expect(r.state.activeColor).toBe('a');
  });

  it('refuses a wrap from 9 to 1, a change of direction, a gap and a second color (BAD_CHAIN)', () => {
    rejects(s(), play([num('a', 9), num('a', 1)]), 'BAD_CHAIN');
    rejects(s(), play([num('a', 5), num('a', 6), num('a', 5, 1)]), 'BAD_CHAIN');
    rejects(s(), play([num('a', 5), num('a', 7)]), 'BAD_CHAIN');
    rejects(s(), play([num('a', 5), num('b', 6)]), 'BAD_CHAIN');
  });
});

describe('sets (AC-19)', () => {
  it('plays a set of one number in any colors', () => {
    const state = chainState({
      hands: [[num('a', 5), num('b', 5), num('c', 5), num('d', 9)], [num('d', 1)]],
      discard: [num('a', 3)],
      activeColor: 'a',
    });
    const r = ok(state, play([num('a', 5), num('b', 5), num('c', 5)]));
    expect(r.state.activeColor).toBe('c');
  });

  it('plays both copies of the same card as a set', () => {
    const state = chainState({
      hands: [[num('a', 5), num('a', 5, 1), num('d', 9)], [num('d', 1)]],
      discard: [num('a', 3)],
      activeColor: 'a',
    });
    ok(state, play([num('a', 5), num('a', 5, 1)]));
  });

  it('applies a set of Skips once per card', () => {
    const state = chainState({
      hands: [
        [act('a', 'skip'), act('b', 'skip'), num('d', 9)],
        [num('d', 1)],
        [num('d', 2)],
        [num('d', 3)],
      ],
      discard: [num('a', 3)],
      activeColor: 'a',
    });
    const r = ok(state, play([act('a', 'skip'), act('b', 'skip')]));
    expect(ofType(r.events, 'turnSkipped').map((e) => e.seat)).toEqual([1, 2]);
    expect(r.state.current).toBe(3);
  });

  it('flips direction once per Reverse with 3 seats', () => {
    const state = chainState({
      hands: [
        [act('a', 'reverse'), act('b', 'reverse'), num('d', 9)],
        [num('d', 1)],
        [num('d', 2)],
      ],
      discard: [num('a', 3)],
      activeColor: 'a',
    });
    const r = ok(state, play([act('a', 'reverse'), act('b', 'reverse')]));
    expect(ofType(r.events, 'directionReversed').map((e) => e.direction)).toEqual([-1, 1]);
    expect(r.state.direction).toBe(1);
    expect(r.state.current).toBe(1);
  });

  it('treats each Reverse as a Skip with 2 seats, capped so the player plays again (AC-5)', () => {
    const state = chainState({
      hands: [[act('a', 'reverse'), act('b', 'reverse'), num('d', 9)], [num('d', 1)]],
      discard: [num('a', 3)],
      activeColor: 'a',
    });
    const r = ok(state, play([act('a', 'reverse'), act('b', 'reverse')]));
    expect(ofType(r.events, 'turnSkipped').map((e) => e.seat)).toEqual([1]);
    expect(r.state.direction).toBe(1);
    expect(r.state.current).toBe(0);
  });

  describe('skipped seats are capped at seats − 1 (AC-5)', () => {
    it('gives the player another turn when 2 seats play 2 Skips', () => {
      const state = chainState({
        hands: [[act('a', 'skip'), act('b', 'skip'), num('d', 9)], [num('d', 1)]],
        discard: [num('a', 3)],
        activeColor: 'a',
      });
      const r = ok(state, play([act('a', 'skip'), act('b', 'skip')]));
      expect(ofType(r.events, 'turnSkipped').map((e) => e.seat)).toEqual([1]);
      expect(r.state.current).toBe(0);
    });

    it('lands back on the player when 3 seats play 2 Skips', () => {
      const state = chainState({
        hands: [[act('a', 'skip'), act('b', 'skip'), num('d', 9)], [num('d', 1)], [num('d', 2)]],
        discard: [num('a', 3)],
        activeColor: 'a',
      });
      const r = ok(state, play([act('a', 'skip'), act('b', 'skip')]));
      expect(ofType(r.events, 'turnSkipped').map((e) => e.seat)).toEqual([1, 2]);
      expect(r.state.current).toBe(0);
    });

    it('wastes extra Skips instead of wrapping when 3 seats play 3', () => {
      const state = chainState({
        hands: [
          [act('a', 'skip'), act('b', 'skip'), act('c', 'skip'), num('d', 9)],
          [num('d', 1)],
          [num('d', 2)],
        ],
        discard: [num('a', 3)],
        activeColor: 'a',
      });
      const r = ok(state, play([act('a', 'skip'), act('b', 'skip'), act('c', 'skip')]));
      expect(ofType(r.events, 'turnSkipped').map((e) => e.seat)).toEqual([1, 2]);
      expect(r.state.current).toBe(0);
      expect(r.state.seats[0]?.hand).toEqual([num('d', 9)]);
    });

    it('caps in the reversed direction too', () => {
      const state = chainState({
        hands: [
          [act('a', 'skip'), act('b', 'skip'), act('c', 'skip'), act('d', 'skip'), num('d', 9)],
          [num('d', 1)],
          [num('d', 2)],
          [num('d', 3)],
        ],
        discard: [num('a', 3)],
        activeColor: 'a',
        direction: -1,
      });
      const r = ok(
        state,
        play([act('a', 'skip'), act('b', 'skip'), act('c', 'skip'), act('d', 'skip')]),
      );
      expect(ofType(r.events, 'turnSkipped').map((e) => e.seat)).toEqual([3, 2, 1]);
      expect(r.state.current).toBe(0);
    });
  });

  it('adds 2 per Draw 2 in a set', () => {
    const state = chainState({
      hands: [[act('a', 'draw2'), act('b', 'draw2'), num('d', 9)], [num('d', 1)]],
      discard: [num('a', 3)],
      activeColor: 'a',
    });
    const r = ok(state, play([act('a', 'draw2'), act('b', 'draw2')]));
    expect(r.state.penalty).toEqual({ amount: 4 });
    expect(ofType(r.events, 'penaltyStacked')[0]).toMatchObject({ amount: 4, target: 1 });
  });

  it('answers a Draw 2 stack with a set of Draw 2s', () => {
    const state = chainState({
      hands: [[act('b', 'draw2'), act('c', 'draw2'), num('d', 9)], [num('d', 1)]],
      discard: [act('a', 'draw2')],
      activeColor: 'a',
      penalty: 2,
    });
    const r = ok(state, play([act('b', 'draw2'), act('c', 'draw2')]));
    expect(r.state.penalty).toEqual({ amount: 6 });
    expect(r.state.seats[0]?.stats.stacksPassed).toBe(1);
  });

  it('refuses mixed faces and any wild or Bomb (BAD_CHAIN)', () => {
    const state = chainState({
      hands: [
        [num('a', 5), act('a', 'skip'), act('a', 'reverse'), wild(), wild(1), BOMB, num('a', 6)],
        [num('d', 1)],
      ],
      discard: [num('a', 3)],
      activeColor: 'a',
    });
    rejects(state, play([num('a', 5), act('a', 'skip')]), 'BAD_CHAIN');
    rejects(state, play([act('a', 'skip'), act('a', 'reverse')]), 'BAD_CHAIN');
    rejects(state, play([num('a', 5), wild()]), 'BAD_CHAIN');
    rejects(state, play([wild(), wild(1)]), 'BAD_CHAIN');
    rejects(state, play([num('a', 6), BOMB]), 'BAD_CHAIN');
  });
});

describe('chain validation order (spec 0002, Play validation order)', () => {
  const s = (o: Partial<CraftOptions> = {}) =>
    chainState({
      hands: [[num('a', 5), num('a', 6), num('b', 5), num('c', 9)], [num('d', 1)]],
      discard: [num('a', 3)],
      activeColor: 'a',
      ...o,
    });

  it('refuses a chain whose first card does not match (NO_MATCH), before its shape', () => {
    rejects(
      s({ discard: [num('d', 3)], activeColor: 'd' }),
      play([num('a', 5), num('a', 6)]),
      'NO_MATCH',
    );
    rejects(
      s({ discard: [num('d', 3)], activeColor: 'd' }),
      play([num('a', 5), num('c', 9)]),
      'NO_MATCH',
    );
  });

  it('refuses a color on a chain (COLOR_NOT_ALLOWED)', () => {
    rejects(s(), play([num('a', 5), num('a', 6)], { color: 'a' }), 'COLOR_NOT_ALLOWED');
  });

  it('refuses a chain that does not answer a pending stack (MUST_ANSWER_PENALTY)', () => {
    rejects(
      s({ discard: [act('a', 'draw2')], penalty: 2 }),
      play([num('a', 5), num('a', 6)]),
      'MUST_ANSWER_PENALTY',
    );
  });

  it('refuses a chain with chains off (TWIST_DISABLED)', () => {
    const classic = craft({
      hands: [[num('a', 5), num('a', 6), num('c', 9)], [num('d', 1)]],
      discard: [num('a', 3)],
      activeColor: 'a',
    });
    rejects(classic, play([num('a', 5), num('a', 6)]), 'TWIST_DISABLED');
  });

  it('plays a drawn card only alone (NOT_DRAWN_CARD)', () => {
    const state = s({ stage: 'drawnDecision', drawnCard: num('a', 6) });
    rejects(state, play([num('a', 6), num('a', 5)]), 'NOT_DRAWN_CARD');
    rejects(state, play([num('a', 5), num('a', 6)]), 'NOT_DRAWN_CARD');
  });
});

describe('chains, BLITZ! and going out (AC-9, AC-10, AC-19)', () => {
  it('honors the BLITZ! flag on a chain that leaves 1 card', () => {
    const state = chainState({
      hands: [[num('a', 5), num('a', 6), num('c', 9)], [num('d', 1)]],
      discard: [num('a', 3)],
      activeColor: 'a',
    });
    const called = ok(state, play([num('a', 5), num('a', 6)], { blitz: true }));
    expect(called.state.seats[0]?.calledBlitz).toBe(true);
    expect(eventTypes(called.events)).toContain('blitzCalled');
    const silent = ok(state, play([num('a', 5), num('a', 6)]));
    expect(silent.state.blitzWindows).toEqual([{ seat: 0, deadline: null }]);
  });

  it('goes out with a chain that empties the hand', () => {
    const state = chainState({
      hands: [[num('a', 5), num('a', 6)], [num('d', 1)]],
      discard: [num('a', 3)],
      activeColor: 'a',
    });
    const r = ok(state, play([num('a', 5), num('a', 6)]));
    expect(r.state.phase).toBe('over');
    expect(r.state.result?.[0]).toMatchObject({ seat: 0, place: 1 });
  });
});

describe('chainNext (AC-18, AC-19)', () => {
  const hand = [
    num('a', 5),
    num('a', 6),
    num('a', 7),
    num('b', 5),
    num('c', 9),
    act('a', 'skip'),
    act('b', 'skip'),
  ];
  const s = (o: Partial<CraftOptions> = {}) =>
    chainState({ hands: [hand, [num('d', 1)]], discard: [num('a', 3)], activeColor: 'a', ...o });

  it('gives the playable singles for an empty chain', () => {
    expect(chainNext(view(s(), 0), [])).toEqual([
      num('a', 5),
      num('a', 6),
      num('a', 7),
      act('a', 'skip'),
    ]);
  });

  it('gives every legal extension in hand order', () => {
    const v = view(s(), 0);
    expect(chainNext(v, [num('a', 5)])).toEqual([num('a', 6), num('b', 5)]);
    expect(chainNext(v, [num('a', 6)])).toEqual([num('a', 5), num('a', 7)]);
    expect(chainNext(v, [num('a', 5), num('a', 6)])).toEqual([num('a', 7)]);
    expect(chainNext(v, [num('a', 7), num('a', 6)])).toEqual([num('a', 5)]);
    expect(chainNext(v, [act('a', 'skip')])).toEqual([act('b', 'skip')]);
  });

  it('gives nothing for a chain that is not legal so far', () => {
    const v = view(s(), 0);
    expect(chainNext(v, [num('b', 5)])).toEqual([]); // not a legal first card
    expect(chainNext(v, [num('a', 5), num('a', 7)])).toEqual([]); // not a run or set
    expect(chainNext(v, [num('a', 5), num('a', 5)])).toEqual([]); // repeated card
    expect(chainNext(v, [num('a', 5), num('d', 1)])).toEqual([]); // not in hand
  });

  it('gives nothing past one card off turn, in drawnDecision or with chains off', () => {
    expect(chainNext(view(s(), 1), [num('d', 1)])).toEqual([]);
    const drawn = view(s({ stage: 'drawnDecision', drawnCard: num('a', 6) }), 0);
    expect(chainNext(drawn, [])).toEqual([num('a', 6)]);
    expect(chainNext(drawn, [num('a', 6)])).toEqual([]);
    const classic = craft({
      hands: [hand, [num('d', 1)]],
      discard: [num('a', 3)],
      activeColor: 'a',
    });
    expect(chainNext(view(classic, 0), [num('a', 5)])).toEqual([]);
  });

  it('offers only answering cards under a stack', () => {
    const v = view(
      chainState({
        hands: [[act('b', 'draw2'), act('c', 'draw2'), num('a', 5), num('a', 6)], [num('d', 1)]],
        discard: [act('a', 'draw2')],
        activeColor: 'a',
        penalty: 2,
      }),
      0,
    );
    expect(chainNext(v, [])).toEqual([act('b', 'draw2'), act('c', 'draw2')]);
    expect(chainNext(v, [act('b', 'draw2')])).toEqual([act('c', 'draw2')]);
  });

  it('never offers a wild or Bomb', () => {
    const v = view(
      chainState({
        hands: [[num('a', 5), wild(), BOMB, num('b', 5)], [num('d', 1)]],
        discard: [num('a', 3)],
        activeColor: 'a',
      }),
      0,
    );
    expect(chainNext(v, [num('a', 5)]).map((id) => cardOf(id).color)).not.toContain(null);
  });
});
