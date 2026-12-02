// Starter bots (spec 0004, AC-11): the 500 seed simulate run, determinism, and the policy's
// choices on hand built views.

import {
  cardOf,
  createMatch,
  deriveSeed,
  legalPlays,
  resolveRules,
  seedRng,
  simulate,
  view,
} from '@/engine';
import type { CardId, MatchState, PlayerView, Setup } from '@/engine';

import {
  mostHeldColor,
  starterPolicy,
  starterThinkMs,
  STARTER_THINK_MAX_MS,
  STARTER_THINK_MIN_MS,
} from '../starter';

const SEEDS = 500;
const setupFor = (seed: number, seats: 2 | 3 | 4): Setup => ({
  seed,
  rules: resolveRules('classic', { seats }),
});

/** Ids from the fixed table: color a numbers are 0..17, color b 18..35, Prism 96, Prism +4 100. */
const A1 = 0;
const A5 = 8;
const B3 = 22;
const B7 = 30;
const C2 = 38;
const PRISM = 96;
const PRISM4 = 100;

/** A settled view for seat 0 with its turn open, built from a real match and then edited. */
function myTurn(edit: (s: MatchState) => void): PlayerView {
  const state = JSON.parse(JSON.stringify(createMatch(setupFor(1, 4)).state)) as MatchState;
  state.current = 0;
  state.turn = { stage: 'choose', after: 'choose', drawnCard: null, deadline: null };
  edit(state);
  return view(state, 0);
}

describe('starterPolicy over seeded matches', () => {
  it(`finishes ${SEEDS} matches on 2, 3 and 4 seats with no rejected move`, () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const seats = ((seed % 3) + 2) as 2 | 3 | 4;
      const { state } = simulate(setupFor(seed, seats), starterPolicy);
      expect(state.phase).toBe('over');
    }
  });

  it('replays identically from the same seed', () => {
    for (const seed of [7, 42, 9001]) {
      const a = simulate(setupFor(seed, 4), starterPolicy);
      const b = simulate(setupFor(seed, 4), starterPolicy);
      expect(b.moves).toEqual(a.moves);
    }
  });

  it('misses BLITZ! on some plays from 2 cards and calls it on most', () => {
    let called = 0;
    let missed = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const { events } = simulate(setupFor(seed, 4), starterPolicy);
      called += events.filter((e) => e.type === 'blitzCalled').length;
      missed += events.filter((e) => e.type === 'blitzMissed').length;
    }
    expect(missed).toBeGreaterThan(0);
    const rate = missed / (called + missed);
    expect(rate).toBeGreaterThan(0.1);
    expect(rate).toBeLessThan(0.3);
  });
});

describe('starterPolicy choices', () => {
  const rng = () => seedRng(deriveSeed(123, 1));

  it('passes when it is not its turn or the turn is settling', () => {
    expect(
      starterPolicy(
        myTurn((s) => (s.current = 1)),
        rng(),
      ),
    ).toBeNull();
    expect(
      starterPolicy(
        myTurn((s) => (s.turn.stage = 'awaitingSettle')),
        rng(),
      ),
    ).toBeNull();
  });

  it('plays a playable card and draws only when nothing is playable', () => {
    const v = myTurn((s) => {
      s.seats[0]!.hand = [A5, B3, C2];
      s.discard = [A1];
      s.activeColor = 'a';
    });
    expect(starterPolicy(v, rng())).toEqual({ type: 'play', seat: 0, cards: [A5] });

    const none = myTurn((s) => {
      s.seats[0]!.hand = [B3, C2];
      s.discard = [A1];
      s.activeColor = 'a';
    });
    expect(starterPolicy(none, rng())).toEqual({ type: 'draw', seat: 0 });
  });

  it('always plays the drawn card in its drawn decision', () => {
    const v = myTurn((s) => {
      s.seats[0]!.hand = [B3, C2, A5];
      s.discard = [A1];
      s.activeColor = 'a';
      s.turn = { stage: 'drawnDecision', after: 'drawnDecision', drawnCard: A5, deadline: null };
    });
    expect(legalPlays(v).playable).toEqual([A5]);
    expect(starterPolicy(v, rng())).toMatchObject({ type: 'play', cards: [A5] });
  });

  it('names the color it holds most for a Prism, ties going to COLORS order', () => {
    const v = myTurn((s) => {
      s.seats[0]!.hand = [PRISM, B3, B7, C2];
      s.discard = [A1];
      s.activeColor = 'a';
    });
    expect(starterPolicy(v, rng())).toMatchObject({ cards: [PRISM], color: 'b' });
    expect(mostHeldColor([C2, B3])).toBe('b');
    expect(mostHeldColor([PRISM, PRISM4])).toBeNull();
  });

  it('rolls BLITZ! on a play from a 2 card hand, and only then', () => {
    const two = myTurn((s) => {
      s.seats[0]!.hand = [A5, B3];
      s.discard = [A1];
      s.activeColor = 'a';
    });
    const intent = starterPolicy(two, rng());
    expect(intent).toMatchObject({ type: 'play', cards: [A5] });
    expect(typeof (intent as { blitz?: boolean }).blitz).toBe('boolean');

    const three = myTurn((s) => {
      s.seats[0]!.hand = [A5, B3, C2];
      s.discard = [A1];
      s.activeColor = 'a';
    });
    expect(starterPolicy(three, rng())).not.toHaveProperty('blitz');
  });

  it('answers a penalty stack when it can', () => {
    const DRAW2_A = 76;
    const DRAW2_B = 82;
    expect(cardOf(DRAW2_A).face).toBe('draw2');
    const v = myTurn((s) => {
      s.seats[0]!.hand = [A5, DRAW2_B, C2] as CardId[];
      s.discard = [DRAW2_A];
      s.activeColor = 'a';
      s.penalty = { amount: 2 };
    });
    expect(starterPolicy(v, rng())).toEqual({ type: 'play', seat: 0, cards: [DRAW2_B] });
  });
});

describe('starterThinkMs', () => {
  it('stays within 500 to 1200 ms and is seeded', () => {
    const r = seedRng(5);
    for (let i = 0; i < 1000; i++) {
      const ms = starterThinkMs(r);
      expect(ms).toBeGreaterThanOrEqual(STARTER_THINK_MIN_MS);
      expect(ms).toBeLessThanOrEqual(STARTER_THINK_MAX_MS);
    }
    expect(starterThinkMs(seedRng(9))).toBe(starterThinkMs(seedRng(9)));
  });
});
