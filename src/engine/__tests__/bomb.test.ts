// Hot Potato Bomb (spec 0002 AC-24; spec 0011 AC-1, AC-2): lighting, passing, keeping, the
// blast at tick step 3, and the powers with a lit bomb (spec 0008 AC-25).

import { CARD_COUNT, cardOf } from '../cards';
import { rotateCharacters } from '../characters';
import { nextDeadline } from '../deadline';
import { randInt } from '../rng';
import { resolveRules } from '../ruleset';
import { builtTwists } from '../rules/twists';
import { randomPolicy, simulate } from '../simulate';
import type {
  CardId,
  EngineEvent,
  MatchState,
  Move,
  RngState,
  RulesOverrides,
  Seat,
} from '../types';
import { legalPlays, view } from '../view';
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

const BOMB_A: CardId = 104;
const BOMB_B: CardId = 105;
const BOMB: RulesOverrides = { twists: { bomb: true } };
const FUSE_SPAN = 25000 - 15000 + 1;

const ofType = <T extends EngineEvent['type']>(events: EngineEvent[], type: T) =>
  events.filter((e): e is Extract<EngineEvent, { type: T }> => e.type === type);

/** The fuse the next lighting play will draw from `state`, without touching its RNG. */
function nextFuse(state: MatchState): number {
  const rng = [...state.rng] as RngState;
  return 15000 + randInt(rng, FUSE_SPAN);
}

/** 3 seats with the bomb on, seat 0 to play in `choose`, a3 on top. */
function table(o: Partial<CraftOptions> = {}): MatchState {
  return craft({
    hands: [
      [BOMB_A, num('a', 5), num('a', 6), num('b', 2)],
      [num('a', 7), num('b', 7), num('d', 9)],
      [num('b', 1), num('c', 2), num('d', 3)],
    ],
    discard: [num('a', 3)],
    activeColor: 'a',
    rules: BOMB,
    ...o,
  });
}

/** Puts a burning bomb on `holder`, due at `explodesAt`. */
function lit(state: MatchState, holder: Seat, explodesAt: number | null = 20000): MatchState {
  state.bomb = { holder, fuseMs: 20000, explodesAt };
  return state;
}

const play = (seat: Seat, cards: CardId[], at = 100, extra: Partial<Move> = {}): Move =>
  ({ type: 'play', seat, cards, at, ...extra }) as Move;
const settle = (at: number): Move => ({ type: 'settle', at });
const tick = (at: number): Move => ({ type: 'tick', at });

const last = (events: EngineEvent[]) => events[events.length - 1];

describe('lighting (spec 0011 AC-1)', () => {
  it('lights on the next seat, and the settle that follows starts the fuse', () => {
    const s = table();
    const fuseMs = nextFuse(s);
    const played = ok(s, play(0, [BOMB_A]));
    expect(played.state.bomb).toEqual({ holder: 1, fuseMs, explodesAt: null });
    expect(last(played.events)).toEqual({ type: 'bombLit', at: 100, holder: 1, fuseMs });
    expect(played.state.activeColor).toBe('a');

    const settled = ok(played.state, settle(350));
    expect(settled.state.bomb).toEqual({ holder: 1, fuseMs, explodesAt: 350 + fuseMs });
    expect(nextDeadline(settled.state)).toBe(350 + fuseMs);
    // Later settles never reset a burning fuse.
    const again = run(settled.state, [play(1, [num('a', 7)], 500), settle(700)]).state;
    expect(again.bomb?.explodesAt).toBe(350 + fuseMs);
  });

  it('draws the fuse from [fuseMinMs, fuseMaxMs]', () => {
    const fuses = new Set<number>();
    for (let seed = 1; seed <= 200; seed++) {
      const s = table({ seed, rules: { twists: { bomb: true }, fuseMinMs: 100, fuseMaxMs: 103 } });
      const bomb = ok(s, play(0, [BOMB_A])).state.bomb;
      fuses.add(bomb?.fuseMs ?? -1);
    }
    expect([...fuses].sort()).toEqual([100, 101, 102, 103]);
  });

  it('is steered by the direction of play', () => {
    const s = table({ direction: -1 });
    expect(ok(s, play(0, [BOMB_A])).state.bomb?.holder).toBe(2);
  });

  it('lands on the seat after a frozen next seat, after its skip', () => {
    const s = table();
    const frozen = s.seats[1];
    if (!frozen) throw new Error('no seat 1');
    frozen.frozen = true;
    const { state, events } = ok(s, play(0, [BOMB_A]));
    expect(state.bomb?.holder).toBe(2);
    expect(eventTypes(events).slice(-3)).toEqual(['turnSkipped', 'turnStarted', 'bombLit']);
  });

  it('cannot be played facing a stack, so a lighting turn never takes one', () => {
    rejects(table({ penalty: 2 }), play(0, [BOMB_A]), 'MUST_ANSWER_PENALTY');
  });

  it('a Bomb as the last card ends the match: no light, no RNG drawn', () => {
    const s = table({ hands: [[BOMB_A], [num('a', 7)], [num('b', 1)]] });
    const { state, events } = ok(s, play(0, [BOMB_A]));
    expect(state.phase).toBe('over');
    expect(state.bomb).toBeNull();
    expect(state.rng).toEqual(s.rng);
    expect(eventTypes(events)).not.toContain('bombLit');
  });

  it('a lighting play that hits the turn cap lights nothing and draws no RNG', () => {
    const s = table({ turnCount: 1999 });
    const { state, events } = ok(s, play(0, [BOMB_A]));
    expect(state.phase).toBe('over');
    expect(state.bomb).toBeNull();
    expect(state.rng).toEqual(s.rng);
    expect(eventTypes(events)).not.toContain('bombLit');
  });

  it('a rejected Bomb play changes nothing and draws no RNG', () => {
    rejects(table(), play(1, [BOMB_A]), 'NOT_YOUR_TURN');
    rejects(table(), play(0, [BOMB_B]), 'CARD_NOT_IN_HAND');
  });
});

describe('passing and keeping (spec 0011 AC-1)', () => {
  it('any play by the holder passes it to the seat that takes the next turn', () => {
    const { state, events } = ok(lit(table(), 0), play(0, [num('a', 5)]));
    expect(state.bomb).toEqual({ holder: 1, fuseMs: 20000, explodesAt: 20000 });
    expect(last(events)).toEqual({ type: 'bombPassed', at: 100, from: 0, to: 1 });
  });

  it("a holder's Skip passes past the skipped seat; a Reverse passes backwards", () => {
    const skip = table({ hands: [[act('a', 'skip'), num('b', 2)], [num('a', 7)], [num('b', 1)]] });
    expect(ok(lit(skip, 0), play(0, [act('a', 'skip')])).state.bomb?.holder).toBe(2);
    const rev = table({
      hands: [[act('a', 'reverse'), num('b', 2)], [num('a', 7)], [num('b', 1)]],
    });
    expect(ok(lit(rev, 0), play(0, [act('a', 'reverse')])).state.bomb?.holder).toBe(2);
  });

  it('a 2 seat Skip keeps it on the holder, with no event', () => {
    const s = craft({
      hands: [[act('a', 'skip'), num('b', 2)], [num('a', 7)]],
      discard: [num('a', 3)],
      rules: BOMB,
    });
    const { state, events } = ok(lit(s, 0), play(0, [act('a', 'skip')]));
    expect(state.current).toBe(0);
    expect(state.bomb?.holder).toBe(0);
    expect(eventTypes(events)).not.toContain('bombPassed');
  });

  it('a chain by the holder passes it once', () => {
    const s = table({ rules: { twists: { bomb: true, chains: true } } });
    const { state, events } = ok(lit(s, 0), play(0, [num('a', 5), num('a', 6)]));
    expect(state.bomb?.holder).toBe(1);
    expect(ofType(events, 'bombPassed')).toHaveLength(1);
  });

  it('is the last event, after a stack it aims', () => {
    const s = table({ hands: [[act('a', 'draw2'), num('b', 2)], [num('a', 7)], [num('b', 1)]] });
    const { events } = ok(lit(s, 0), play(0, [act('a', 'draw2')]));
    expect(eventTypes(events).slice(-3)).toEqual(['penaltyStacked', 'turnStarted', 'bombPassed']);
  });

  it('a Bomb played while one is lit keeps the color and lights nothing', () => {
    // By the holder: it passes, as any play by the holder does.
    const byHolder = table({ activeColor: 'c', discard: [num('c', 3)] });
    const { state, events } = ok(lit(byHolder, 0), play(0, [BOMB_A]));
    expect(state.activeColor).toBe('c');
    expect(state.bomb).toEqual({ holder: 1, fuseMs: 20000, explodesAt: 20000 });
    expect(eventTypes(events)).not.toContain('bombLit');
    expect(ofType(events, 'bombPassed')).toHaveLength(1);
    expect(state.rng).toEqual(byHolder.rng);

    // By anyone else: nothing happens to the bomb.
    const other = ok(lit(table(), 2), play(0, [BOMB_A]));
    expect(other.state.bomb).toEqual({ holder: 2, fuseMs: 20000, explodesAt: 20000 });
    expect(eventTypes(other.events).filter((t) => t.startsWith('bomb'))).toEqual([]);
  });

  it('a play by a seat that is not the holder never moves it', () => {
    const { state, events } = ok(lit(table(), 2), play(0, [num('a', 5)]));
    expect(state.bomb?.holder).toBe(2);
    expect(eventTypes(events)).not.toContain('bombPassed');
  });

  it('draw, keep, a taken stack and a timeout keep it', () => {
    // A draw with nothing playable passes the turn; the holder keeps the bomb.
    const plain = { drawPile: [num('c', 9)] };
    const drew = ok(lit(table(plain), 0), { type: 'draw', seat: 0, at: 100 });
    expect(drew.state.current).toBe(1);
    expect(drew.state.bomb?.holder).toBe(0);

    // A playable drawn card, kept.
    const decision = ok(lit(table({ drawPile: [num('a', 9)] }), 0), {
      type: 'draw',
      seat: 0,
      at: 100,
    }).state;
    const kept = run(decision, [settle(200), { type: 'keep', seat: 0, at: 300 }]).state;
    expect(kept.current).toBe(1);
    expect(kept.bomb?.holder).toBe(0);

    // A taken stack.
    const took = ok(lit(table({ penalty: 2 }), 0), { type: 'draw', seat: 0, at: 100 });
    expect(eventTypes(took.events)).toContain('penaltyTaken');
    expect(took.state.bomb?.holder).toBe(0);

    // A timeout (spec 0010 Follow-up).
    const clocked = table({
      rules: { twists: { bomb: true, shotClock: true } },
      stage: 'awaitingSettle',
    });
    const running = ok(lit(clocked, 0), settle(0)).state;
    const timedOut = ok(running, tick(6000));
    expect(eventTypes(timedOut.events)).toContain('timeout');
    expect(timedOut.state.current).toBe(1);
    expect(timedOut.state.bomb?.holder).toBe(0);
  });
});

describe('slams (spec 0009 Follow-up, spec 0011 AC-1)', () => {
  const SLAMS: RulesOverrides = { twists: { bomb: true, slamIn: true } };
  const TARGET = num('a', 5, 0);
  const TWIN = num('a', 5, 1);

  /** 4 seats; seat 0 plays a5 at 100, settled at 100: the window is open 100 to 1300. */
  function windowOpen(holder: Seat, explodesAt: number): MatchState {
    const s = craft({
      hands: [
        [TARGET, num('b', 2), num('c', 3)],
        [num('a', 7), num('b', 7), num('d', 9)],
        [TWIN, num('c', 6), num('d', 2)],
        [num('b', 8), num('c', 8)],
      ],
      discard: [num('a', 3)],
      rules: SLAMS,
    });
    return run(lit(s, holder, explodesAt), [play(0, [TARGET]), settle(100)]).state;
  }

  it('a winning slam by the holder passes it', () => {
    const s = windowOpen(2, 20000);
    const claimed = ok(s, { type: 'slam', seat: 2, card: TWIN, at: 500 }).state;
    const { state, events } = ok(claimed, tick(1300));
    expect(ofType(events, 'slamWon')).toHaveLength(1);
    expect(state.bomb?.holder).toBe(3);
    expect(last(events)).toEqual({ type: 'bombPassed', at: 1300, from: 2, to: 3 });
  });

  it('a winning slam by a seat that is not the holder leaves it', () => {
    const s = windowOpen(1, 20000);
    const claimed = ok(s, { type: 'slam', seat: 2, card: TWIN, at: 500 }).state;
    const { state, events } = ok(claimed, tick(1300));
    expect(state.bomb?.holder).toBe(1);
    expect(eventTypes(events)).not.toContain('bombPassed');
  });

  it('a slam close and a blast at the same time: the close first, then the new holder blows', () => {
    const s = windowOpen(2, 1300);
    const claimed = ok(s, { type: 'slam', seat: 2, card: TWIN, at: 500 }).state;
    const before = claimed.seats[3]?.hand.length ?? 0;
    const { state, events } = ok(claimed, tick(1300));
    const types = eventTypes(events);
    expect(types.indexOf('slamWindowClosed')).toBeLessThan(types.indexOf('bombPassed'));
    expect(types.indexOf('bombPassed')).toBeLessThan(types.indexOf('bombExploded'));
    expect(ofType(events, 'bombExploded')).toEqual([{ type: 'bombExploded', at: 1300, holder: 3 }]);
    expect(state.seats[3]?.hand.length).toBe(before + 4);
    expect(state.seats[2]?.stats.bombBlasts).toBe(0);
    expect(state.seats[3]?.stats.bombBlasts).toBe(1);
  });
});

describe('the blast (spec 0011 AC-1, tick step 3)', () => {
  it('draws 4 for the holder and counts it, changing nothing else', () => {
    const s = lit(table({ current: 1 }), 0, 5000);
    const { state, events } = ok(s, tick(5000));
    expect(eventTypes(events)).toEqual([
      'bombExploded',
      'cardDrawn',
      'cardDrawn',
      'cardDrawn',
      'cardDrawn',
    ]);
    expect(ofType(events, 'cardDrawn').every((e) => e.reason === 'bomb' && e.seat === 0)).toBe(
      true,
    );
    expect(state.seats[0]?.hand.length).toBe(8);
    expect(state.seats[0]?.stats.bombBlasts).toBe(1);
    expect(state.bomb).toBeNull();
    expect(state.current).toBe(1);
    expect(state.turn).toEqual(s.turn);
    expect(state.direction).toBe(s.direction);
  });

  it.each(['choose', 'drawnDecision', 'awaitingSettle'] as const)(
    'leaves the stage, deadline and penalty alone in stage %s',
    (stage) => {
      const drawn = num('a', 9);
      const s = lit(
        table({
          stage,
          drawnCard: stage === 'drawnDecision' ? drawn : null,
          penalty: stage === 'choose' ? 2 : undefined,
        }),
        0,
        5000,
      );
      if (stage === 'drawnDecision') s.seats[0]?.hand.push(drawn);
      const { state } = ok(s, tick(5000));
      expect(state.turn).toEqual(s.turn);
      expect(state.penalty).toEqual(s.penalty);
      expect(state.current).toBe(0);
    },
  );

  it('keeps the turn deadline when the clock runs', () => {
    const s = table({
      rules: { twists: { bomb: true, shotClock: true } },
      stage: 'awaitingSettle',
    });
    const running = ok(lit(s, 1, 3000), settle(0)).state;
    expect(running.turn.deadline).toBe(6000);
    const { state } = ok(running, tick(3000));
    expect(state.turn).toEqual(running.turn);
  });

  it('draws what exists when both piles run short', () => {
    // 1 card in the draw pile, 2 in the discard (1 of them the top): 2 cards in reach.
    const s = lit(table({ drawPile: [num('c', 9)], discard: [num('c', 8), num('a', 3)] }), 0, 5000);
    const { state, events } = ok(s, tick(5000));
    expect(ofType(events, 'cardDrawn')).toHaveLength(2);
    expect(ofType(events, 'drawSkipped')).toEqual([
      { type: 'drawSkipped', at: 5000, seat: 0, missing: 2 },
    ]);
    expect(state.seats[0]?.hand.length).toBe(6);
    expect(state.seats[0]?.stats.bombBlasts).toBe(1);
  });

  it('a blast and a turn deadline at the same time: the blast first, then the timeout', () => {
    const s = table({
      rules: { twists: { bomb: true, shotClock: true } },
      stage: 'awaitingSettle',
    });
    const running = ok(lit(s, 0, 6000), settle(0)).state;
    const { state, events } = ok(running, tick(6000));
    const types = eventTypes(events);
    expect(types.slice(0, 5)).toEqual([
      'bombExploded',
      'cardDrawn',
      'cardDrawn',
      'cardDrawn',
      'cardDrawn',
    ]);
    expect(types.indexOf('timeout')).toBeGreaterThan(types.indexOf('bombExploded'));
    expect(state.seats[0]?.hand.length).toBe(4 + 4 + 1);
    expect(state.current).toBe(1);
  });

  it('clears an open BLITZ! window and a call on the holder, with no BLITZ! penalty', () => {
    const s = lit(table({ current: 1 }), 0, 5000);
    const holder = s.seats[0];
    if (!holder) throw new Error('no seat 0');
    holder.hand = [num('b', 2)];
    s.blitzWindows = [{ seat: 0, deadline: 6000 }];
    const { state, events } = ok(s, tick(5000));
    expect(state.blitzWindows).toEqual([]);
    expect(eventTypes(events)).not.toContain('blitzMissed');
    expect(state.seats[0]?.stats.blitzMisses).toBe(0);

    const called = lit(table({ current: 1 }), 0, 5000);
    const caller = called.seats[0];
    if (!caller) throw new Error('no seat 0');
    caller.hand = [num('b', 2)];
    caller.calledBlitz = true;
    expect(ok(called, tick(5000)).state.seats[0]?.calledBlitz).toBe(false);
  });

  it('a holder who goes out ends the match with no blast', () => {
    const s = lit(table({ hands: [[num('a', 5)], [num('a', 7)], [num('b', 1)]] }), 0, 5000);
    const { state, events } = ok(s, play(0, [num('a', 5)]));
    expect(state.phase).toBe('over');
    expect(state.bomb).toBeNull();
    expect(nextDeadline(state)).toBeNull();
    expect(eventTypes(events).filter((t) => t.startsWith('bomb'))).toEqual([]);
  });

  it('a tick before the fuse is due is refused', () => {
    rejects(lit(table(), 0, 5000), tick(4999), 'BAD_TICK');
  });
});

describe('powers with a lit bomb (spec 0008 AC-25)', () => {
  const POWERS: RulesOverrides = { twists: { bomb: true, meter: true } };

  function withPower(characterId: 'frostbyte' | 'ember' | 'aegis', seat: Seat = 0): MatchState {
    const s = table({ rules: POWERS });
    const st = s.seats[seat];
    if (!st) throw new Error(`no seat ${seat}`);
    st.characterId = characterId;
    st.meter = 5;
    return s;
  }

  it('the holder fires a power and keeps the bomb', () => {
    const s = lit(withPower('frostbyte'), 0);
    const { state, events } = ok(s, { type: 'firePower', seat: 0, at: 100, args: { target: 1 } });
    expect(state.bomb?.holder).toBe(0);
    expect(eventTypes(events)).not.toContain('bombPassed');
  });

  it("a frozen holder's skip keeps the bomb on it", () => {
    const s = lit(table({ rules: POWERS }), 1);
    const frozen = s.seats[1];
    if (!frozen) throw new Error('no seat 1');
    frozen.frozen = true;
    const { state, events } = ok(s, play(0, [num('a', 5)]));
    expect(state.current).toBe(2);
    expect(state.bomb?.holder).toBe(1);
    expect(eventTypes(events)).not.toContain('bombPassed');
  });

  it('a shielded holder still draws 4 and keeps the shield', () => {
    const s = lit(table({ rules: POWERS, current: 1 }), 0, 5000);
    const holder = s.seats[0];
    if (!holder) throw new Error('no seat 0');
    holder.shield = 2;
    const { state } = ok(s, tick(5000));
    expect(state.seats[0]?.hand.length).toBe(8);
    expect(state.seats[0]?.shield).toBe(2);
  });

  it('a Bomb card is never in powerCards', () => {
    const s = lit(withPower('ember'), 0);
    const settled = view(s, 0);
    const legal = legalPlays(settled);
    expect(legal.canFirePower).toBe(true);
    expect(legal.powerCards).not.toContain(BOMB_A);
  });
});

describe('the bomb off', () => {
  it('stays null: a Wild +4 or any play never lights anything', () => {
    const s = craft({
      hands: [[wild4(), num('a', 5)], [num('a', 7)], [num('b', 1)]],
      discard: [num('a', 3)],
    });
    const { state } = ok(s, play(0, [wild4()], 100, { color: 'b' }));
    expect(state.bomb).toBeNull();
  });
});

describe('the view (spec 0011 AC-1)', () => {
  it('shows every seat the holder, the fuse and when it blows', () => {
    const s = lit(table(), 2, 9000);
    for (const seat of [0, 1, 2]) {
      expect(view(s, seat).bomb).toEqual({ holder: 2, fuseMs: 20000, explodesAt: 9000 });
    }
    expect(view(table(), 0).bomb).toBeNull();
  });
});

describe('simulate with the bomb (spec 0011 AC-3)', () => {
  it('finishes 1000 seeded matches with every built twist, keeping every bomb rule', () => {
    const seen = { blasts: 0, slamPasses: 0, litWhileLit: 0, holderOut: 0 };
    const marks = new Uint8Array(CARD_COUNT);
    for (let seed = 0; seed < 1000; seed++) {
      const seats = ([2, 3, 4] as const)[seed % 3] as 2 | 3 | 4;
      const setup = {
        seed,
        rules: resolveRules('classic', { seats, twists: builtTwists() }),
        characters: rotateCharacters(seed, seats),
      };
      const blasts = new Array<number>(seats).fill(0);
      let prev: MatchState | null = null;
      const onMove = (state: MatchState, move: Move, events: EngineEvent[]): void => {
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
        let slammer: Seat | null = null;
        for (const e of events) {
          if (e.type === 'bombExploded') {
            seen.blasts += 1;
            blasts[e.holder] = (blasts[e.holder] ?? 0) + 1;
          } else if (e.type === 'slamWon') {
            slammer = e.seat;
          } else if (e.type === 'bombPassed' && e.from === slammer) {
            seen.slamPasses += 1;
          } else if (
            e.type === 'cardsPlayed' &&
            prev?.bomb &&
            e.cards.some((id) => cardOf(id).face === 'bomb')
          ) {
            seen.litWhileLit += 1;
          } else if (e.type === 'matchOver' && e.reason === 'out') {
            const winner = state.seats.findIndex((st) => st.hand.length === 0);
            if (prev?.bomb?.holder === winner) seen.holderOut += 1;
          }
        }
        if (state.bomb && state.bomb.explodesAt !== null && state.bomb.explodesAt < state.now) {
          throw new Error(`seed ${seed}: a fuse ran past its blast`);
        }
        prev = state;
      };
      // simulate throws on any rejected move.
      const { state: end } = simulate(setup, randomPolicy, { onMove });
      if (end.phase !== 'over') throw new Error(`seed ${seed} did not finish`);
      if (end.bomb !== null) throw new Error(`seed ${seed}: a bomb outlived the match`);
      end.seats.forEach((st, i) => {
        if (st.stats.bombBlasts !== blasts[i]) {
          throw new Error(
            `seed ${seed}: seat ${i} bombBlasts ${st.stats.bombBlasts}, blasts ${blasts[i]}`,
          );
        }
      });
    }
    expect(seen.blasts).toBeGreaterThan(0);
    expect(seen.slamPasses).toBeGreaterThan(0);
    expect(seen.litWhileLit).toBeGreaterThan(0);
    expect(seen.holderOut).toBeGreaterThan(0);
  }, 10_000);
});
