// Bots chain (spec 0007, AC-18 and AC-19): chain candidates in the fixed order, the chain cap,
// answering sets under a penalty, chain scoring and the BLITZ! flag for a play leaving 1 card.

import { cardOf, randInt, seedRng, view } from '../../engine';
import type { CardId, PlayerView, RngState } from '../../engine';
import { act, craft, num } from '../../engine/__tests__/support/fixtures';
import type { CraftOptions } from '../../engine/__tests__/support/fixtures';
import { botThinkMs, candidates, policyWithSkill, scoreCandidates } from '../policy';
import type { Candidate } from '../policy';
import { botProfile } from '../roster';
import { AWARENESS, SKILLS, STYLES, THINK } from '../tuning';

const BLITZ = { twists: { chains: true, meter: true } };

const A1 = num('a', 1);
const A5 = num('a', 5);
const A6 = num('a', 6);
const A7 = num('a', 7);
const B3 = num('b', 3);
const B5 = num('b', 5);
const B5_COPY = num('b', 5, 1);
const C3 = num('c', 3);
const C5 = num('c', 5);
const C9 = num('c', 9);
const SKIP_A = act('a', 'skip');
const SKIP_B = act('b', 'skip');
const FLIP_A = act('a', 'reverse');
const FLIP_B = act('b', 'reverse');
const DRAW2_A = act('a', 'draw2');
const DRAW2_B = act('b', 'draw2');
const DRAW2_C = act('c', 'draw2');
const filler = (n: number): CardId[] => Array.from({ length: n }, (_, i) => num('d', (i % 9) + 1));

/** A settled Blitz view for seat 1 on a crafted table (4 seats unless `others` says), seat 1 to move. */
function blitzView(
  mine: CardId[],
  o: Partial<CraftOptions> & { others?: number[]; classic?: boolean } = {},
): PlayerView {
  const counts = o.others ?? [7, 7, 7, 7];
  const hands = counts.map((n, i) => (i === 1 ? mine : filler(n)));
  const state = craft({
    hands,
    discard: [A1],
    activeColor: 'a',
    current: 1,
    ...(o.classic ? {} : { rules: BLITZ }),
    ...o,
  });
  return view(state, 1);
}

const play = (card: CardId): Candidate => ({ kind: 'play', card });
const chain = (...cards: CardId[]): Candidate => ({ kind: 'chain', cards });
const DRAW: Candidate = { kind: 'draw' };

describe('chain candidates (AC-18)', () => {
  // a5 a6 a7 on an a1: runs from every starter, then the a5 b5 set group.
  const hand = [A5, A6, A7, B5, C9];

  it('lists singles, then runs per starter (up, then down, shortest first), then sets, then draw', () => {
    expect(candidates(blitzView(hand), SKILLS.normal)).toEqual([
      play(A5),
      play(A6),
      play(A7),
      chain(A5, A6),
      chain(A5, A6, A7),
      chain(A6, A7),
      chain(A6, A5),
      chain(A7, A6),
      chain(A7, A6, A5),
      chain(A5, B5),
      DRAW,
    ]);
  });

  it('caps chains at 2 cards for Easy, and has no cap at Hard', () => {
    const easy = candidates(blitzView(hand), SKILLS.easy);
    expect(easy.filter((c) => c.kind === 'chain')).toEqual([
      chain(A5, A6),
      chain(A6, A7),
      chain(A6, A5),
      chain(A7, A6),
      chain(A5, B5),
    ]);
    const long = [A1, num('a', 2), num('a', 3), num('a', 4), A5];
    const hard = candidates(blitzView(long, { discard: [num('b', 1)] }), SKILLS.hard);
    expect(hard).toContainEqual(chain(...long));
    const normal = candidates(blitzView(long, { discard: [num('b', 1)] }), SKILLS.normal);
    expect(normal.every((c) => c.kind !== 'chain' || c.cards.length <= 3)).toBe(true);
  });

  it('builds each set length from the pool: first legal play, middle in hand order, each distinct last', () => {
    // Only a5 is playable; b5 and its copy share a face and color, so only one ends a chain.
    const pool = [B5, A5, C5, B5_COPY, C9];
    expect(candidates(blitzView(pool), SKILLS.normal)).toEqual([
      play(A5),
      chain(A5, B5),
      chain(A5, C5),
      chain(A5, C5, B5),
      chain(A5, B5, C5),
      DRAW,
    ]);
    const hard = candidates(blitzView(pool), SKILLS.hard).filter((c) => c.kind === 'chain');
    expect(hard.slice(4)).toEqual([chain(A5, C5, B5_COPY, B5), chain(A5, B5, B5_COPY, C5)]);
  });

  it('drops a chain with the same faces and colors as an earlier one', () => {
    // Two a6 copies: the run a5 a6 is listed once, not once per copy.
    const list = candidates(blitzView([A5, A6, num('a', 6, 1)]), SKILLS.normal);
    const runs = list.filter(
      (c) => c.kind === 'chain' && c.cards.length === 2 && c.cards[0] === A5,
    );
    expect(runs).toEqual([chain(A5, A6)]);
  });

  it('under a penalty lists only answering sets, and still offers taking the stack', () => {
    const v = blitzView([DRAW2_A, A5, A6, DRAW2_B], { discard: [DRAW2_C], penalty: 2 });
    expect(candidates(v, SKILLS.normal)).toEqual([
      play(DRAW2_A),
      play(DRAW2_B),
      chain(DRAW2_B, DRAW2_A),
      chain(DRAW2_A, DRAW2_B),
      DRAW,
    ]);
    const scores = scoreCandidates('volt', 'normal', v);
    expect(scores[scores.length - 1]).toBe(-2);
  });

  it('has no chains in a drawn decision or in Classic', () => {
    const drawn = blitzView([A5, A6], { stage: 'drawnDecision', drawnCard: A5 });
    expect(candidates(drawn, SKILLS.hard)).toEqual([play(A5), { kind: 'keep' }]);
    const classic = candidates(blitzView(hand, { classic: true }), SKILLS.hard);
    expect(classic).toEqual([play(A5), play(A6), play(A7), DRAW]);
  });

  it('counts chain candidates in think time', () => {
    const v = blitzView(hand);
    const [min, max] = STYLES[botProfile('volt').personality].thinkMs;
    const rng = seedRng(5);
    const base = min + randInt([...rng] as RngState, max - min + 1);
    const extra = THINK.perExtraCandidateMs * THINK.maxExtraCandidates;
    expect(botThinkMs('volt', 'normal', v, rng)).toBe(base + extra);
  });
});

describe('chain scoring (AC-19)', () => {
  it('scores a run with the last card terms once, plus the chain terms', () => {
    const style = STYLES.cautious;
    const v = blitzView([A5, A6, B3]);
    const list = candidates(v, SKILLS.normal);
    const scores = scoreCandidates('nova', 'normal', v);
    const at = list.findIndex((c) => c.kind === 'chain' && c.cards.join() === [A5, A6].join());
    // number once; color stays a; b3 is not a, so no shed; next seat at 7, no awareness.
    expect(scores[at]).toBeCloseTo(style.number + style.chainCard + style.numberChain, 10);
  });

  it('counts attack per card and actionSet per card for a set of colored actions', () => {
    const style = STYLES.aggressive;
    const v = blitzView([SKIP_A, SKIP_B, C3]);
    const list = candidates(v, SKILLS.normal);
    const scores = scoreCandidates('volt', 'normal', v);
    const at = list.findIndex(
      (c) => c.kind === 'chain' && c.cards.join() === [SKIP_A, SKIP_B].join(),
    );
    const expected = style.attack * 2 + style.colorChange + style.chainCard + style.actionSet * 2;
    expect(scores[at]).toBeCloseTo(expected, 10);
  });

  it('adds goOut when the chain empties the hand', () => {
    const style = STYLES.aggressive;
    const v = blitzView([A5, A6]);
    const list = candidates(v, SKILLS.normal);
    const scores = scoreCandidates('volt', 'normal', v);
    const at = list.findIndex((c) => c.kind === 'chain');
    const expected = style.number + style.chainCard + style.numberChain + style.goOut;
    expect(scores[at]).toBeCloseTo(expected, 10);
  });

  it('scores an even number of Flips as no Flip, and uses every card’s points', () => {
    // 3 seats under Hard: the seat before and the seat after Volt are both low.
    const style = STYLES.aggressive;
    const v = blitzView([FLIP_A, FLIP_B, C3], { others: [2, 3, 2] });
    const list = candidates(v, SKILLS.hard);
    const scores = scoreCandidates('volt', 'hard', v);
    const single = list.findIndex((c) => c.kind === 'play' && c.card === FLIP_A);
    const pair = list.findIndex(
      (c) => c.kind === 'chain' && c.cards.join() === [FLIP_A, FLIP_B].join(),
    );
    const points = (ids: CardId[]) =>
      ids.reduce((s, id) => s + cardOf(id).points, 0) / AWARENESS.shedPointsDivisor;
    const redirect = AWARENESS.redirectToLow + AWARENESS.redirectAwayFromLow;
    expect(scores[single]).toBeCloseTo(style.attack + redirect + points([FLIP_A]), 10);
    expect(scores[pair]).toBeCloseTo(
      style.attack * 2 +
        style.colorChange +
        points([FLIP_A, FLIP_B]) +
        style.chainCard +
        style.actionSet * 2,
      10,
    );
  });

  it('arms BLITZ! for a chain that leaves exactly 1 card, and not for one that leaves more', () => {
    const sure = {
      slip: 0,
      blitzMiss: 0,
      lateCall: 0,
      awareness: 'next' as const,
      chainCap: 3 as const,
      powerAim: 'best' as const,
      slamNotice: 0,
      slamReactMs: [0, 0] as const,
    };
    const volt = policyWithSkill('volt', sure);
    expect(volt(blitzView([SKIP_A, SKIP_B, C3]), seedRng(1))).toEqual({
      type: 'play',
      seat: 1,
      cards: [SKIP_A, SKIP_B],
      blitz: true,
    });
    const four = volt(blitzView([SKIP_A, SKIP_B, C3, C9]), seedRng(1));
    expect(four).toEqual({ type: 'play', seat: 1, cards: [SKIP_A, SKIP_B] });
    const missed = policyWithSkill('volt', { ...sure, blitzMiss: 1 });
    expect(missed(blitzView([SKIP_A, SKIP_B, C3]), seedRng(1))).toMatchObject({ blitz: false });
  });
});
