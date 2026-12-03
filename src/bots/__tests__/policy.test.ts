// Bot core (spec 0005, build task 1): roster and lineup, the styles on hand built views, the
// skill dials, the RNG order, pacing and late call delays. AC-1, AC-4 to AC-8, AC-10.

import {
  nextFloat,
  nextU32,
  randInt,
  resolveRules,
  seedRng,
  shuffle,
  deriveSeed,
  simulate,
  view,
} from '../../engine';
import type { CardId, PlayerView, RngState } from '../../engine';
import { act, craft, num, wild, wild4 } from '../../engine/__tests__/support/fixtures';
import type { CraftOptions } from '../../engine/__tests__/support/fixtures';
import {
  botThinkMs,
  candidates,
  lateCallDelay,
  makeBotPolicy,
  policyWithSkill,
  scoreCandidates,
} from '../policy';
import {
  BOT_IDS,
  BOT_ROSTER,
  botProfile,
  drawLineup,
  isBotId,
  isDifficulty,
  LINEUP_STREAM,
} from '../roster';
import { SKILLS, STYLES } from '../tuning';
import type { BotId, Difficulty } from '../types';

const A1 = num('a', 1);
const A5 = num('a', 5);
const A7 = num('a', 7);
const B3 = num('b', 3);
const B7 = num('b', 7);
const C2 = num('c', 2);
const SKIP_A = act('a', 'skip');
const FLIP_A = act('a', 'reverse');
const DRAW2_A = act('a', 'draw2');
const DRAW2_B = act('b', 'draw2');
const filler = (n: number): CardId[] => Array.from({ length: n }, (_, i) => num('d', (i % 9) + 1));

/** A settled view for `seat` (default 1) on a crafted 4 seat table, seat 1 to move. */
function seatView(
  mine: CardId[],
  o: Partial<CraftOptions> & { others?: number[]; seat?: number } = {},
): PlayerView {
  const seat = o.seat ?? 1;
  const counts = o.others ?? [7, 7, 7, 7];
  const hands = counts.map((n, i) => (i === seat ? mine : filler(n)));
  // Fillers are color d numbers: keep d off the discard so they never match by accident.
  const state = craft({ hands, discard: [A1], activeColor: 'a', current: seat, ...o });
  return view(state, seat);
}

/** A fresh stream whose first float is at or above `min` (no slip) and below `max`. */
function rngWhere(test: (floats: number[]) => boolean, draws = 2): RngState {
  for (let seed = 1; seed < 100_000; seed++) {
    const probe = seedRng(seed);
    const floats = Array.from({ length: draws }, () => nextFloat(probe));
    if (test(floats)) return seedRng(seed);
  }
  throw new Error('no seed found');
}
const noSlip = () => rngWhere(([f]) => f! >= 0.5, 1);

/** Up to `n` fresh streams from seeds 1..n whose first float clears the Normal slip (0.12). */
function noSlipSeeds(n: number): RngState[] {
  const out: RngState[] = [];
  for (let seed = 1; seed <= n; seed++) {
    if (nextFloat(seedRng(seed)) >= SKILLS.normal.slip) out.push(seedRng(seed));
  }
  return out;
}

function playOf(policy: ReturnType<typeof makeBotPolicy>, v: PlayerView, rng: RngState) {
  return policy(v, rng);
}

describe('roster and lineup (AC-1)', () => {
  it('has the three rivals with fixed personalities and tags', () => {
    expect(BOT_ROSTER).toEqual([
      { id: 'volt', name: 'Volt', personality: 'aggressive', tag: 'Aggro', favorite: 'frostbyte' },
      { id: 'nova', name: 'Nova', personality: 'cautious', tag: 'Careful', favorite: 'aegis' },
      { id: 'pixel', name: 'Pixel', personality: 'chaotic', tag: 'Chaos', favorite: null },
    ]);
    expect(BOT_IDS).toEqual(['volt', 'nova', 'pixel']);
    expect(botProfile('nova').tag).toBe('Careful');
    expect(isBotId('pixel')).toBe(true);
    expect(isBotId('rex')).toBe(false);
    expect(isDifficulty('hard')).toBe(true);
    expect(isDifficulty('expert')).toBe(false);
  });

  it('draws a seeded shuffle from the lineup stream and takes the first seats - 1', () => {
    for (const seed of [1, 42, 9001, 0xffffffff]) {
      const expected = shuffle(seedRng(deriveSeed(seed, LINEUP_STREAM)), [...BOT_IDS]);
      expect(drawLineup(seed, 3)).toEqual(expected);
      expect(drawLineup(seed, 2)).toEqual(expected.slice(0, 2));
      expect(drawLineup(seed, 1)).toEqual(expected.slice(0, 1));
    }
  });

  it('puts every rival in seat 1 for some seeds', () => {
    const firsts = new Set<BotId>();
    for (let seed = 1; seed <= 30; seed++) firsts.add(drawLineup(seed, 3)[0]!);
    expect(firsts.size).toBe(3);
  });
});

describe('candidates', () => {
  it('lists playable cards in hand order, then draw', () => {
    const v = seatView([B3, A5, C2, A7]);
    expect(candidates(v, SKILLS.normal)).toEqual([
      { kind: 'play', card: A5 },
      { kind: 'play', card: A7 },
      { kind: 'draw' },
    ]);
  });

  it('is [play drawn, keep] in a drawn decision, and empty off turn', () => {
    const v = seatView([B3, A5], { stage: 'drawnDecision', drawnCard: A5 });
    expect(candidates(v, SKILLS.normal)).toEqual([{ kind: 'play', card: A5 }, { kind: 'keep' }]);
    expect(candidates(seatView([A5], { current: 2 }), SKILLS.normal)).toEqual([]);
    expect(makeBotPolicy('volt', 'normal')(seatView([A5], { current: 2 }), seedRng(1))).toBeNull();
    const settling = seatView([A5], { stage: 'awaitingSettle' });
    expect(makeBotPolicy('volt', 'normal')(settling, seedRng(1))).toBeNull();
  });
});

describe('Volt, attack first (AC-5)', () => {
  const volt = makeBotPolicy('volt', 'normal');

  it('plays the +2 over the 5', () => {
    const v = seatView([A5, DRAW2_A, B3]);
    expect(playOf(volt, v, noSlip())).toEqual({ type: 'play', seat: 1, cards: [DRAW2_A] });
  });

  it('answers a penalty stack it can answer', () => {
    const v = seatView([A5, DRAW2_B, B3], { discard: [DRAW2_A], penalty: 2 });
    expect(playOf(volt, v, noSlip())).toEqual({ type: 'play', seat: 1, cards: [DRAW2_B] });
  });

  it('wants the attack more when the next seat is low', () => {
    const calm = scoreCandidates('volt', 'normal', seatView([A5, SKIP_A]));
    const low = scoreCandidates('volt', 'normal', seatView([A5, SKIP_A], { others: [7, 7, 1, 7] }));
    expect(low[1]! - calm[1]!).toBeCloseTo(5);
    const two = scoreCandidates('volt', 'normal', seatView([A5, SKIP_A], { others: [7, 7, 2, 7] }));
    expect(two[1]! - calm[1]!).toBeCloseTo(3);
    const easy = scoreCandidates('volt', 'easy', seatView([A5, SKIP_A], { others: [7, 7, 1, 7] }));
    expect(easy[1]).toBe(calm[1]);
  });

  it('names the color it holds most for a Wild', () => {
    const v = seatView([wild(), B3, B7, C2]);
    expect(playOf(volt, v, noSlip())).toMatchObject({ cards: [wild()], color: 'b' });
  });
});

describe('Nova, hoards defence (AC-6)', () => {
  const hand = [A5, DRAW2_A, B3];

  it('plays the 5 with the next seat at 7 cards, and the +2 at 2 or 1 card (Normal)', () => {
    const nova = makeBotPolicy('nova', 'normal');
    expect(playOf(nova, seatView(hand), noSlip())).toMatchObject({ cards: [A5] });
    for (const low of [2, 1]) {
      const v = seatView(hand, { others: [7, 7, low, 7] });
      expect(playOf(nova, v, noSlip())).toMatchObject({ cards: [DRAW2_A] });
    }
  });

  it('never lifts the hold at Easy', () => {
    const nova = makeBotPolicy('nova', 'easy');
    for (const low of [2, 1]) {
      const v = seatView(hand, { others: [7, 7, low, 7] });
      expect(
        playOf(
          nova,
          v,
          rngWhere(([f]) => f! >= 0.5, 1),
        ),
      ).toMatchObject({ cards: [A5] });
    }
  });

  it('holds a plain Wild until it is down to 2 cards', () => {
    const nova = makeBotPolicy('nova', 'normal');
    const three = seatView([wild(), B3, A5]);
    expect(playOf(nova, three, noSlip())).toMatchObject({ cards: [A5] });
    const scores = scoreCandidates('nova', 'normal', seatView([wild(), B3]));
    // At 2 cards the Wild weight is +1, so the Wild beats drawing.
    expect(scores[0]).toBeGreaterThan(scores[1]!);
  });

  it('keeps a drawn Skip when the roll lands under 0.6, else plays it', () => {
    const nova = makeBotPolicy('nova', 'normal');
    const v = seatView([B3, SKIP_A, C2], { stage: 'drawnDecision', drawnCard: SKIP_A });
    const keepRng = rngWhere(([slip, keep]) => slip! >= 0.12 && keep! < 0.6);
    expect(nova(v, keepRng)).toEqual({ type: 'keep', seat: 1 });
    const playRng = rngWhere(([slip, keep]) => slip! >= 0.12 && keep! >= 0.6);
    expect(nova(v, playRng)).toMatchObject({ type: 'play', cards: [SKIP_A] });
  });

  it('holds a Wild +4 with the next seat at 7 cards, and plays it at 2 or 1 card (Normal)', () => {
    const nova = makeBotPolicy('nova', 'normal');
    const held = [A5, wild4(), B3];
    expect(playOf(nova, seatView(held), noSlip())).toMatchObject({ cards: [A5] });
    for (const low of [2, 1]) {
      const v = seatView(held, { others: [7, 7, low, 7] });
      expect(playOf(nova, v, noSlip())).toMatchObject({ cards: [wild4()] });
    }
  });

  it('answers a penalty stack with the Wild +4 it holds', () => {
    const nova = makeBotPolicy('nova', 'normal');
    const v = seatView([A5, wild4(), B3], { discard: [DRAW2_A], penalty: 2 });
    expect(playOf(nova, v, noSlip())).toMatchObject({ type: 'play', cards: [wild4()] });
  });

  it('always plays a drawn number card (no keep roll)', () => {
    const nova = makeBotPolicy('nova', 'normal');
    const v = seatView([B3, A5, C2], { stage: 'drawnDecision', drawnCard: A5 });
    const keepRng = rngWhere(([slip, keep]) => slip! >= 0.12 && keep! < 0.6);
    expect(nova(v, keepRng)).toMatchObject({ type: 'play', cards: [A5] });
  });
});

describe('Pixel, whims and color swaps (AC-7)', () => {
  it('picks a random Wild color, even with a one color hand', () => {
    const pixel = makeBotPolicy('pixel', 'hard');
    const v = seatView([wild(), B3, B7]);
    const colors = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) {
      const intent = pixel(v, seedRng(seed));
      if (intent?.type === 'play' && intent.cards[0] === wild()) colors.add(intent.color!);
    }
    expect(colors.size).toBe(4);
  });

  it('likes plays that change the color', () => {
    // B1 matches the C1 by face and swaps the color; C2 keeps it. Neither sheds anything.
    const v = seatView([num('b', 1), C2], { discard: [num('c', 1)], activeColor: 'c' });
    const scores = scoreCandidates('pixel', 'normal', v);
    expect(scores[0]! - scores[1]!).toBeCloseTo(STYLES.chaotic.colorChange);
  });

  it('outside a slip, sometimes draws while holding a playable card, where Volt never does', () => {
    const v = seatView([A5, B3, C2]);
    const moves = (id: BotId) =>
      noSlipSeeds(200).map((rng) => makeBotPolicy(id, 'normal')(v, rng)?.type);
    expect(moves('pixel')).toContain('draw');
    expect(moves('pixel')).toContain('play');
    expect(moves('volt')).not.toContain('draw');
  });

  it('outside a slip, sometimes keeps a playable drawn number card, where Volt never does', () => {
    const v = seatView([B3, A5, C2], { stage: 'drawnDecision', drawnCard: A5 });
    const moves = (id: BotId) =>
      noSlipSeeds(200).map((rng) => makeBotPolicy(id, 'normal')(v, rng)?.type);
    expect(moves('pixel')).toContain('keep');
    expect(moves('pixel')).toContain('play');
    expect(moves('volt')).not.toContain('keep');
  });

  it('draws one noise float per candidate, in order, after the slip roll', () => {
    // 3 candidates (A5, A7, draw), 3 cards in hand: slip + 3 noise, no color, no BLITZ!.
    const v = seatView([A5, A7, B3]);
    const rng = rngWhere(([f]) => f! >= 0.12, 1);
    const copy = [...rng] as RngState;
    makeBotPolicy('pixel', 'normal')(v, rng);
    for (let i = 0; i < 4; i++) nextU32(copy);
    expect(rng).toEqual(copy);
  });
});

describe('skill dials (AC-8)', () => {
  const base = SKILLS.normal;

  it('with slip 1 the move is uniform over the candidates', () => {
    const policy = policyWithSkill('volt', { ...base, slip: 1 });
    const v = seatView([A5, A7, DRAW2_A, B3]);
    const counts = new Map<string, number>();
    const N = 3000;
    for (let seed = 1; seed <= N; seed++) {
      const intent = policy(v, seedRng(seed))!;
      const key = intent.type === 'play' ? String(intent.cards[0]) : intent.type;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBe(4);
    for (const n of counts.values()) expect(Math.abs(n / N - 0.25)).toBeLessThan(0.04);
  });

  it('with blitzMiss 1 a play from 2 cards is never armed', () => {
    const policy = policyWithSkill('volt', { ...base, slip: 0, blitzMiss: 1 });
    const v = seatView([A5, B3]);
    for (let seed = 1; seed <= 50; seed++) {
      expect(policy(v, seedRng(seed))).toMatchObject({ type: 'play', blitz: false });
    }
  });

  it('only a play from a 2 card hand carries the BLITZ! flag', () => {
    const volt = makeBotPolicy('volt', 'hard');
    expect(volt(seatView([A5, B3]), noSlip())).toHaveProperty('blitz');
    expect(volt(seatView([A5, B3, C2]), noSlip())).not.toHaveProperty('blitz');
  });

  it('Hard Volt at 3 cards with a Wild and a number plays the number (Endgame)', () => {
    const v = seatView([wild(), A5, B3]);
    expect(makeBotPolicy('volt', 'hard')(v, noSlip())).toMatchObject({ cards: [A5] });
    // Without the Endgame term the Wild's shed term wins.
    expect(makeBotPolicy('volt', 'normal')(v, noSlip())).toMatchObject({ cards: [wild()] });
    const hard = scoreCandidates('volt', 'hard', v);
    const normal = scoreCandidates('volt', 'normal', v);
    expect(hard[0]! - normal[0]!).toBeCloseTo(-3);
  });

  it('a Flip under all, with low seats on both sides, scores both redirect terms and no bonus', () => {
    const v = seatView([FLIP_A, B3, C2], { others: [2, 7, 2, 7] });
    const normal = scoreCandidates('volt', 'normal', v);
    const hard = scoreCandidates('volt', 'hard', v);
    const calm = scoreCandidates('volt', 'normal', seatView([FLIP_A, B3, C2]));
    // No attack bonus for a Flip at Normal, even with the next seat low.
    expect(normal[0]).toBe(calm[0]);
    // Hard: -4 (hands the turn to seat 0) + 2 (turns away from seat 2) + 10 / 10 shed points.
    expect(hard[0]! - normal[0]!).toBeCloseTo(-4 + 2 + 1);
  });

  it('with 2 seats a Flip gets the Skip attack bonus and no redirect terms', () => {
    const v = seatView([FLIP_A, B3], { others: [1, 7], seat: 1 });
    const calm = seatView([FLIP_A, B3], { others: [7, 7], seat: 1 });
    const diff = scoreCandidates('volt', 'hard', v)[0]! - scoreCandidates('volt', 'hard', calm)[0]!;
    expect(diff).toBeCloseTo(5 + 1); // attack bonus at 1 card + shed points
  });

  it('skill never changes the style weights', () => {
    for (const d of ['easy', 'normal', 'hard'] as Difficulty[]) {
      expect(SKILLS[d]).not.toHaveProperty('attack');
    }
  });
});

describe('RNG order (AC-4)', () => {
  it('a single candidate move consumes no slip, noise or pick draw', () => {
    for (const id of BOT_IDS) {
      const v = seatView([B3, C2]); // nothing playable: draw is the only candidate
      const rng = seedRng(5);
      const copy = [...rng];
      expect(makeBotPolicy(id, 'easy')(v, rng)).toEqual({ type: 'draw', seat: 1 });
      expect(rng).toEqual(copy);
    }
  });

  it('a slip draws the slip roll and then one pick', () => {
    const policy = policyWithSkill('nova', { ...SKILLS.easy, slip: 1 });
    const v = seatView([A5, A7, B3]);
    const rng = seedRng(77);
    const copy = [...rng] as RngState;
    const intent = policy(v, rng);
    nextFloat(copy);
    const pick = randInt(copy, 3);
    expect(rng).toEqual(copy);
    expect(intent).toEqual(
      pick === 2 ? { type: 'draw', seat: 1 } : { type: 'play', seat: 1, cards: [[A5, A7][pick]] },
    );
  });

  it('lateCallDelay draws once on a miss and twice on a call', () => {
    const miss = rngWhere(([f]) => f! >= SKILLS.normal.lateCall, 1);
    const missCopy = [...miss] as RngState;
    expect(lateCallDelay('normal', miss)).toBeNull();
    nextU32(missCopy);
    expect(miss).toEqual(missCopy);

    for (const seed of [rngWhere(([f]) => f! < 0.3, 1), rngWhere(([f]) => f! < 0.1, 1)]) {
      const copy = [...seed] as RngState;
      const delay = lateCallDelay('normal', seed)!;
      nextFloat(copy);
      expect(delay).toBe(500 + randInt(copy, 1300));
      expect(seed).toEqual(copy);
      expect(delay).toBeGreaterThanOrEqual(500);
      expect(delay).toBeLessThanOrEqual(1799);
    }
  });
});

describe('pacing (AC-10)', () => {
  const bounds: Record<BotId, [number, number]> = {
    volt: [270, 1300],
    nova: [480, 1900],
    pixel: [180, 2100],
  };

  it('is an integer within each bot’s bounds', () => {
    const views = [
      seatView([B3, C2]),
      seatView([A5, B3]),
      seatView([A5, A7, SKIP_A, DRAW2_A, wild(), wild4(), A1, B3]),
    ];
    for (const id of BOT_IDS) {
      const rng = seedRng(3);
      for (let i = 0; i < 400; i++) {
        const ms = botThinkMs(id, 'normal', views[i % 3]!, rng);
        expect(Number.isInteger(ms)).toBe(true);
        expect(ms).toBeGreaterThanOrEqual(bounds[id][0]);
        expect(ms).toBeLessThanOrEqual(bounds[id][1]);
      }
    }
  });

  it('takes 60% of the base with one candidate, and adds 80 ms per extra candidate', () => {
    const one = seatView([B3, C2]);
    const three = seatView([A5, A7, B3]);
    for (const id of BOT_IDS) {
      const [min, max] = STYLES[botProfile(id).personality].thinkMs;
      const rng = seedRng(11);
      const copy = [...rng] as RngState;
      const base = min + randInt(copy, max - min + 1);
      expect(botThinkMs(id, 'normal', one, rng)).toBe(Math.round(base * 0.6));
      const base2 = min + randInt(copy, max - min + 1);
      expect(botThinkMs(id, 'normal', three, rng)).toBe(base2 + 160);
    }
  });
});

describe('legal and exact over seeded matches (AC-4, smoke)', () => {
  it('every bot at every difficulty finishes matches with no rejected move', () => {
    for (const id of BOT_IDS) {
      for (const d of ['easy', 'normal', 'hard'] as Difficulty[]) {
        const policy = makeBotPolicy(id, d);
        for (let seed = 1; seed <= 15; seed++) {
          const seats = ((seed % 3) + 2) as 2 | 3 | 4;
          const setup = { seed, rules: resolveRules('classic', { seats }) };
          const a = simulate(setup, policy);
          expect(a.state.phase).toBe('over');
          if (seed <= 3) expect(simulate(setup, policy).moves).toEqual(a.moves);
        }
      }
    }
  });
});
