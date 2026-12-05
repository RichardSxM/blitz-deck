// Bots and the Hot Potato Bomb (spec 0011 AC-4): the bomb terms, the drawn card rule while
// holding, the planned move time, and the guarantee that play with no bomb is unchanged.

import {
  builtTwists,
  nextFloat,
  resolveRules,
  rotateCharacters,
  seedRng,
  simulate,
  view,
  type CardId,
  type MatchState,
  type PlayerView,
  type RngState,
} from '../../engine';
import { act, craft, num } from '../../engine/__tests__/support/fixtures';
import type { CraftOptions } from '../../engine/__tests__/support/fixtures';
import {
  botThinkMs,
  candidates,
  holdsBomb,
  hurries,
  makeBotPolicy,
  planTurn,
  scoreCandidates,
  slamDelay,
} from '../policy';
import { AWARENESS, BOMB, SKILLS } from '../tuning';
import type { BotId, Difficulty } from '../types';

const BOMB_A: CardId = 104;
const A1 = num('a', 1);
const A5 = num('a', 5);
const A7 = num('a', 7);
const B3 = num('b', 3);
const SKIP_A = act('a', 'skip');
const BOMB_RULES = { twists: { bomb: true } };
const filler = (n: number): CardId[] => Array.from({ length: n }, (_, i) => num('d', (i % 9) + 1));

/** A settled 4 seat table, seat 1 to move, with the bomb twist on. */
function table(
  mine: CardId[],
  o: Partial<CraftOptions> & { others?: number[]; bomb?: MatchState['bomb'] } = {},
): MatchState {
  const counts = o.others ?? [7, 7, 7, 7];
  const hands = counts.map((n, i) => (i === 1 ? mine : filler(n)));
  const state = craft({
    hands,
    discard: [A1],
    activeColor: 'a',
    current: 1,
    rules: BOMB_RULES,
    ...o,
  });
  state.bomb = o.bomb ?? null;
  return state;
}

const seatView = (mine: CardId[], o: Parameters<typeof table>[1] = {}): PlayerView =>
  view(table(mine, o), 1);

const heldBy = (holder: number, explodesAt: number | null = 30_000) => ({
  holder,
  fuseMs: 20_000,
  explodesAt,
});

const IDS: BotId[] = ['volt', 'nova', 'pixel'];
const AWARE: Difficulty[] = ['normal', 'hard'];

describe('bomb terms (spec 0011 AC-4)', () => {
  it.each(IDS)(
    '%s at Normal and Hard: every play and chain gains passBonus while holding',
    (id) => {
      for (const difficulty of AWARE) {
        const plain = seatView([A5, A7, B3]);
        const held = seatView([A5, A7, B3], { bomb: heldBy(1) });
        const list = candidates(held, SKILLS[difficulty]);
        const before = scoreCandidates(id, difficulty, plain);
        const after = scoreCandidates(id, difficulty, held);
        list.forEach((c, i) => {
          const delta = (after[i] as number) - (before[i] as number);
          if (c.kind === 'play' || c.kind === 'chain') expect(delta).toBeCloseTo(BOMB.passBonus);
          else expect(delta).toBe(0);
        });
      }
    },
  );

  it('adds lowFuseBonus when the fuse is at lowFuseMs or less at the planned move time', () => {
    const v = seatView([A5, B3], { bomb: heldBy(1, 10_000), now: 4000 });
    const play = 0;
    const at = (moveAt: number) => scoreCandidates('volt', 'normal', v, moveAt)[play] as number;
    // 10000 − 4999 = 5001 left: not low. 10000 − 5000 = 5000 left: low.
    expect(at(5000) - at(4999)).toBeCloseTo(BOMB.lowFuseBonus);
    // The default planned time is the view's now (6000 left: not low).
    expect(scoreCandidates('volt', 'normal', v)[play]).toBe(at(4000));
  });

  it('counts a fuse that has not started (explodesAt null) as not low', () => {
    const v = seatView([A5, B3], { bomb: heldBy(1, null) });
    const plain = seatView([A5, B3]);
    const d =
      (scoreCandidates('volt', 'hard', v, 1e9)[0] as number) -
      (scoreCandidates('volt', 'hard', plain)[0] as number);
    expect(d).toBeCloseTo(BOMB.passBonus);
  });

  it('Easy adds nothing', () => {
    for (const id of IDS) {
      const plain = scoreCandidates(id, 'easy', seatView([A5, A7, BOMB_A]));
      const held = scoreCandidates(id, 'easy', seatView([A5, A7, BOMB_A], { bomb: heldBy(1, 1) }));
      expect(held).toEqual(plain);
    }
  });

  it('adds nothing for a bomb another seat holds', () => {
    for (const difficulty of AWARE) {
      const plain = scoreCandidates('volt', difficulty, seatView([A5, A7, B3]));
      const other = scoreCandidates(
        'volt',
        difficulty,
        seatView([A5, A7, B3], { bomb: heldBy(2) }),
      );
      expect(other).toEqual(plain);
    }
  });

  it('Hard adds lightToLow for a Bomb lit on a low seat; Normal does not', () => {
    const bombScore = (difficulty: Difficulty, others: number[]) => {
      const v = seatView([BOMB_A, A5, B3], { others });
      const i = candidates(v, SKILLS[difficulty]).findIndex(
        (c) => c.kind === 'play' && c.card === BOMB_A,
      );
      return scoreCandidates('volt', difficulty, v)[i] as number;
    };
    // A low seat either way (the same shed term); only the receiver (seat 2) changes.
    const onReceiver = [7, 7, AWARENESS.lowHand, 7];
    const elsewhere = [7, 7, 7, AWARENESS.lowHand];
    expect(bombScore('hard', onReceiver) - bombScore('hard', elsewhere)).toBeCloseTo(
      BOMB.lightToLow,
    );
    expect(bombScore('normal', onReceiver)).toBe(bombScore('normal', elsewhere));
  });

  /** Held minus not held, for `card`, on a table with these hand counts. */
  function holdDelta(mine: CardId[], card: CardId, others: number[], frozenSeat?: number) {
    const score = (bomb: MatchState['bomb']) => {
      const state = table(mine, { others, bomb });
      if (frozenSeat !== undefined) {
        const st = state.seats[frozenSeat];
        if (!st) throw new Error(`no seat ${frozenSeat}`);
        st.frozen = true;
      }
      const v = view(state, 1);
      const i = candidates(v, SKILLS.hard).findIndex((c) => c.kind === 'play' && c.card === card);
      return scoreCandidates('volt', 'hard', v)[i] as number;
    };
    return score(heldBy(1)) - score(null);
  }

  it('Hard adds passToLow for a pass whose receiver is low, steered by a Skip', () => {
    const hand = [SKIP_A, A5, B3];
    // A plain play passes to seat 2; a Skip passes to seat 3.
    expect(holdDelta(hand, A5, [7, 7, 1, 7])).toBeCloseTo(BOMB.passBonus + BOMB.passToLow);
    expect(holdDelta(hand, SKIP_A, [7, 7, 1, 7])).toBeCloseTo(BOMB.passBonus);
    expect(holdDelta(hand, SKIP_A, [7, 7, 7, 1])).toBeCloseTo(BOMB.passBonus + BOMB.passToLow);
  });

  it('Hard aims past a frozen next seat, as the turn does', () => {
    expect(holdDelta([A5, B3], A5, [7, 7, 7, 1], 2)).toBeCloseTo(BOMB.passBonus + BOMB.passToLow);
    expect(holdDelta([A5, B3], A5, [7, 7, 1, 7], 2)).toBeCloseTo(BOMB.passBonus);
  });

  it('a 2 seat Skip keeps the bomb, so it gains no passToLow', () => {
    const skipScore = (rival: number, bomb: MatchState['bomb']) => {
      const state = craft({
        hands: [filler(rival), [SKIP_A, A5, B3]],
        discard: [A1],
        current: 1,
        rules: BOMB_RULES,
      });
      state.bomb = bomb;
      const v = view(state, 1);
      const i = candidates(v, SKILLS.hard).findIndex((c) => c.kind === 'play' && c.card === SKIP_A);
      return scoreCandidates('volt', 'hard', v)[i] as number;
    };
    expect(skipScore(1, heldBy(1)) - skipScore(1, null)).toBeCloseTo(BOMB.passBonus);
  });
});

describe('the drawn card while holding (spec 0011 AC-4)', () => {
  /** Nova (cautious) keeps a drawn action at a 0.6 roll: a roll of 0 always keeps. */
  const keepRoll = (): RngState => {
    for (let seed = 1; seed < 100_000; seed++) {
      const probe = seedRng(seed);
      const slip = nextFloat(probe);
      const keep = nextFloat(probe);
      if (slip >= 0.5 && keep < 0.1) return seedRng(seed);
    }
    throw new Error('no seed found');
  };

  function drawn(bomb: MatchState['bomb']): PlayerView {
    const s = table([A5, B3, SKIP_A], { bomb, stage: 'drawnDecision', drawnCard: SKIP_A });
    return view(s, 1);
  }

  it.each(AWARE)('Nova at %s always plays it, never keeps', (difficulty) => {
    const policy = makeBotPolicy('nova', difficulty);
    expect(policy(drawn(null), keepRoll())).toEqual({ type: 'keep', seat: 1 });
    expect(policy(drawn(heldBy(1)), keepRoll())).toMatchObject({ type: 'play', cards: [SKIP_A] });
  });

  it('Easy keeps its normal keep rule', () => {
    const policy = makeBotPolicy('nova', 'easy');
    expect(policy(drawn(heldBy(1)), keepRoll())).toEqual({ type: 'keep', seat: 1 });
  });
});

describe('planTurn (spec 0011 AC-4)', () => {
  it('draws the think time after the decision with no bomb on the seat, as before', () => {
    const v = seatView([A5, A7, B3]);
    const rng = seedRng(9);
    const copy = seedRng(9);
    const plan = planTurn(
      makeBotPolicy('pixel', 'normal'),
      (pv, r) => botThinkMs('pixel', 'normal', pv, r),
      v,
      rng,
    );
    const intent = makeBotPolicy('pixel', 'normal')(v, copy);
    const thinkMs = botThinkMs('pixel', 'normal', v, copy);
    expect(plan).toEqual({ intent, thinkMs });
    expect(rng).toEqual(copy);
  });

  it('holding the bomb, draws the think first and scores at now + think', () => {
    const v = seatView([A5, A7, B3], { bomb: heldBy(1, 9000), now: 3000 });
    expect(holdsBomb(v)).toBe(true);
    const seen: (number | undefined)[] = [];
    const policy = (pv: PlayerView, r: RngState, moveAt?: number) => {
      seen.push(moveAt);
      return makeBotPolicy('volt', 'hard')(pv, r, moveAt);
    };
    const rng = seedRng(4);
    const copy = seedRng(4);
    const plan = planTurn(policy, (pv, r) => botThinkMs('volt', 'hard', pv, r), v, rng);
    const thinkMs = botThinkMs('volt', 'hard', v, copy);
    expect(plan?.thinkMs).toBe(thinkMs);
    expect(seen).toEqual([3000 + thinkMs]);
    expect(plan?.intent).toEqual(makeBotPolicy('volt', 'hard')(v, copy, 3000 + thinkMs));
  });
});

describe('the hurry at a low fuse (spec 0011 AC-4)', () => {
  // now 4000: explodesAt 9000 leaves exactly lowFuseMs (low), 9001 leaves one more (not low).
  const NOW = 4000;
  const low = heldBy(1, NOW + BOMB.lowFuseMs);
  const notLow = heldBy(1, NOW + BOMB.lowFuseMs + 1);
  const DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard'];

  it('hurries only an aware holder of a burning bomb at lowFuseMs or less', () => {
    const at = (bomb: MatchState['bomb']) => seatView([A5, B3], { bomb, now: NOW });
    expect(hurries(at(low), SKILLS.normal)).toBe(true);
    expect(hurries(at(low), SKILLS.hard)).toBe(true);
    expect(hurries(at(low), SKILLS.easy)).toBe(false);
    expect(hurries(at(notLow), SKILLS.hard)).toBe(false);
    expect(hurries(at(heldBy(1, null)), SKILLS.hard)).toBe(false);
    expect(hurries(at(heldBy(2, NOW + 1)), SKILLS.hard)).toBe(false);
    expect(hurries(at(null), SKILLS.hard)).toBe(false);
  });

  /** The think for a view, and the stream left after it. */
  function thinkOf(id: BotId, d: Difficulty, v: PlayerView, seed: number) {
    const rng = seedRng(seed);
    return { ms: botThinkMs(id, d, v, rng), rng };
  }

  it.each([
    ['many candidates', [A5, A7, B3, SKIP_A]],
    ['a single candidate', [A5, B3]],
  ] as const)(
    'with %s, caps the final think at hurryThinkMs for Normal and Hard, same draws',
    (_, hand) => {
      const mine = [...hand];
      const plain = seatView(mine, { bomb: notLow, now: NOW });
      const hurried = seatView(mine, { bomb: low, now: NOW });
      let capped = 0;
      for (const id of IDS) {
        for (const d of DIFFICULTIES) {
          for (let seed = 1; seed <= 40; seed++) {
            const a = thinkOf(id, d, plain, seed);
            const b = thinkOf(id, d, hurried, seed);
            // The roll is drawn either way: the streams end in the same place.
            expect(b.rng).toEqual(a.rng);
            if (d === 'easy') {
              expect(b.ms).toBe(a.ms);
            } else {
              expect(b.ms).toBe(Math.min(a.ms, BOMB.hurryThinkMs));
              if (a.ms > BOMB.hurryThinkMs) capped += 1;
            }
          }
        }
      }
      expect(capped).toBeGreaterThan(0);
    },
  );

  it('leaves the slam delay alone', () => {
    // Seat 1 holds the twin of the top card while holding a low fuse bomb. (`lateCallDelay`
    // reads no view at all, so the bomb cannot reach it.)
    const twin = num('a', 1, 1);
    const open = { target: A1, playedBy: 0, opensAt: NOW, closesAt: NOW + 900, myClaim: null };
    const withWindow = (bomb: MatchState['bomb']): PlayerView => ({
      ...seatView([twin, B3], { bomb, now: NOW }),
      slamWindow: open,
    });
    const plain = withWindow(notLow);
    const hurried = withWindow(low);
    let slams = 0;
    for (const id of IDS) {
      for (const d of DIFFICULTIES) {
        for (let seed = 1; seed <= 20; seed++) {
          const a = slamDelay(id, d, plain, seedRng(seed));
          expect(slamDelay(id, d, hurried, seedRng(seed))).toBe(a);
          if (a !== null && a > BOMB.hurryThinkMs) slams += 1;
        }
      }
    }
    expect(slams).toBeGreaterThan(0);
  });

  it("a holder at drawnDecision checks the hurry again at that stage's now", () => {
    const drawnAt = (now: number) =>
      view(
        table([A5, B3, SKIP_A], { bomb: low, now, stage: 'drawnDecision', drawnCard: SKIP_A }),
        1,
      );
    const before = drawnAt(NOW - 1);
    const after = drawnAt(NOW);
    expect(hurries(before, SKILLS.hard)).toBe(false);
    expect(hurries(after, SKILLS.hard)).toBe(true);
    const plan = planTurn(
      makeBotPolicy('nova', 'hard'),
      (pv, r) => botThinkMs('nova', 'hard', pv, r),
      after,
      seedRng(5),
    );
    expect(plan?.thinkMs).toBeLessThanOrEqual(BOMB.hurryThinkMs);
    expect(plan?.intent).toMatchObject({ type: 'play', cards: [SKIP_A] });
  });
});

describe('play with no bomb is unchanged (spec 0011 AC-4)', () => {
  it('scores every candidate with no bomb in view and no Bomb card exactly as the plain terms', () => {
    // Real views from seeded Blitz matches: whenever no bomb is lit and no candidate holds a Bomb
    // card, a lit bomb on another seat and any planned time change no score (the bomb terms add
    // nothing), so the scores are the pre bomb ones term for term.
    let checked = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const seats = ([2, 3, 4] as const)[seed % 3] as 2 | 3 | 4;
      simulate(
        {
          seed,
          rules: resolveRules('classic', { seats, twists: builtTwists() }),
          characters: rotateCharacters(seed, seats),
        },
        (pv, r) => makeBotPolicy('volt', 'normal')(pv, r),
        {
          onMove: (state) => {
            if (state.phase !== 'playing' || state.bomb !== null) return;
            const seat = state.current;
            const v = view(state, seat);
            if (v.hand.some((id) => id === 104 || id === 105)) return;
            const other = (seat + 1) % seats;
            for (const id of IDS) {
              for (const difficulty of ['easy', 'normal', 'hard'] as Difficulty[]) {
                const base = scoreCandidates(id, difficulty, v);
                const moved = scoreCandidates(id, difficulty, v, v.now + 99_999);
                const elsewhere = scoreCandidates(id, difficulty, { ...v, bomb: heldBy(other, 1) });
                if (base.length > 0) checked += 1;
                expect(moved).toEqual(base);
                expect(elsewhere).toEqual(base);
              }
            }
          },
        },
      );
    }
    expect(checked).toBeGreaterThan(500);
  });

  it('a seat holding no bomb uses its stream in the old order', () => {
    const v = seatView([A5, A7, B3], { bomb: heldBy(2) });
    expect(holdsBomb(v)).toBe(false);
    const rng = seedRng(3);
    const copy = seedRng(3);
    const plan = planTurn(
      makeBotPolicy('nova', 'hard'),
      (pv, r) => botThinkMs('nova', 'hard', pv, r),
      v,
      rng,
    );
    expect(plan?.intent).toEqual(makeBotPolicy('nova', 'hard')(v, copy));
    expect(plan?.thinkMs).toBe(botThinkMs('nova', 'hard', v, copy));
  });
});
