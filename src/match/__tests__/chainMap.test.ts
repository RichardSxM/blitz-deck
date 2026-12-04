// Spec 0007, AC-9: the chain map agrees with the engine's `chainNext`. Runs are walked in full
// and set groups are checked by closure (one fixed order per length), never every ordering, so
// the check stays linear in the hand.

import {
  builtTwists,
  CARD_COUNT,
  cardOf,
  chainNext,
  COLORS,
  createMatch,
  legalPlays,
  nextFloat,
  randInt,
  resolveRules,
  seedRng,
  shuffle,
  view,
} from '@/engine';
import type { CardId, Color, Face, PlayerView, RngState } from '@/engine';

import { buildChainMap, nextFromMap, type ChainKind, type ChainMap } from '../chainMap';

const ALL_IDS: CardId[] = Array.from({ length: CARD_COUNT }, (_, i) => i);

function blitzView(seed: number): PlayerView {
  const rules = resolveRules('classic', { seats: 4, twists: builtTwists() });
  return view(createMatch({ seed, rules }).state, 0);
}

/** The `nth` copy of a card by color and face. */
function card(color: Color, face: Face, nth = 0): CardId {
  const ids = ALL_IDS.filter((id) => cardOf(id).color === color && cardOf(id).face === face);
  const id = ids[nth];
  if (id === undefined) throw new Error(`no card ${color} ${String(face)} #${nth}`);
  return id;
}

/** Your `choose` turn with this hand on this top card. */
function turn(
  base: PlayerView,
  hand: CardId[],
  top: CardId,
  opts: { penalty?: number; color?: Color } = {},
): PlayerView {
  return {
    ...base,
    current: 0,
    hand,
    topCard: top,
    activeColor: opts.color ?? cardOf(top).color ?? 'a',
    penalty: opts.penalty ? { amount: opts.penalty } : null,
    drawnCard: null,
    turn: { stage: 'choose', deadline: null },
  };
}

const sorted = (ids: readonly CardId[]) => [...ids].sort((a, b) => a - b);

/** Checks one turn's map against the engine. Returns how many chains it compared. */
function agree(v: PlayerView): number {
  const map = buildChainMap(v);
  const playable = legalPlays(v).playable;
  let compared = 0;
  const check = (chain: CardId[]) => {
    compared += 1;
    expect({ chain, next: sorted(nextFromMap(map, chain, playable)) }).toEqual({
      chain,
      next: sorted(chainNext(v, chain)),
    });
  };

  expect(sorted(Object.keys(map.links).map(Number))).toEqual(sorted(v.hand));
  expect(map.starters).toEqual(playable.filter((id) => chainNext(v, [id]).length > 0));
  check([]);
  // Every single card, starter or not, agrees on its first step.
  for (const id of v.hand) check([id]);

  let longest = 1;
  for (const s of map.starters) {
    // Runs, walked in full both ways.
    for (const kind of ['runUp', 'runDown'] as ChainKind[]) {
      const chain = [s];
      for (;;) {
        const last = chain[chain.length - 1] as CardId;
        const step = map.links[last]?.[kind].find((id) => !chain.includes(id));
        if (step === undefined) break;
        chain.push(step);
        check([...chain]);
      }
      longest = Math.max(longest, chain.length);
    }
    // The set group holding this starter, by closure in one fixed order.
    const group = [s, ...(map.links[s]?.set ?? [])];
    for (let n = 2; n <= group.length; n++) check(group.slice(0, n));
    longest = Math.max(longest, group.length);
  }
  expect(map.longestPlay).toBe(longest);
  return compared;
}

function randomTurn(rng: RngState, base: PlayerView): PlayerView {
  const deck = shuffle(rng, [...ALL_IDS]);
  const top = deck[0] as CardId;
  const hand = deck.slice(1, 2 + randInt(rng, 14));
  const topCard = cardOf(top);
  const penalty = topCard.face === 'draw2' && nextFloat(rng) < 0.5 ? 2 : 0;
  const color = topCard.color ?? COLORS[randInt(rng, COLORS.length)];
  return turn(base, hand, top, { penalty, ...(color ? { color } : {}) });
}

describe('buildChainMap (spec 0007, AC-9)', () => {
  const base = blitzView(7);

  it('walks a run through cards that cannot start one (a5 a6 a7 on an a4)', () => {
    const v = turn(base, [card('a', 5), card('a', 6), card('a', 7), card('b', 9)], card('a', 4));
    const map = buildChainMap(v);
    const playable = legalPlays(v).playable;
    expect(map.starters).toEqual([card('a', 5), card('a', 6), card('a', 7)]);
    expect(nextFromMap(map, [card('a', 5), card('a', 6)], playable)).toEqual([card('a', 7)]);
    expect(map.longestPlay).toBe(3);
    agree(v);
  });

  it('sorts links into runUp, runDown and set, a second copy going to set', () => {
    const a5 = card('a', 5);
    const v = turn(
      base,
      [a5, card('a', 5, 1), card('a', 6), card('a', 4), card('c', 5), card('b', 6)],
      card('a', 1),
    );
    const links = buildChainMap(v).links[a5];
    expect(links).toEqual({
      runUp: [card('a', 6)],
      runDown: [card('a', 4)],
      set: [card('a', 5, 1), card('c', 5)],
    });
    agree(v);
  });

  it('puts colored action sets in set and never links wilds', () => {
    const skipA = card('a', 'skip');
    const skipD = card('d', 'skip');
    const wild = ALL_IDS.find((id) => cardOf(id).face === 'wild') as CardId;
    const v = turn(base, [skipA, skipD, wild], card('a', 2));
    const map = buildChainMap(v);
    expect(map.links[skipA]).toEqual({ runUp: [], runDown: [], set: [skipD] });
    expect(map.links[wild]).toEqual({ runUp: [], runDown: [], set: [] });
    expect(map.starters).toEqual([skipA]);
    agree(v);
  });

  it('under a penalty only answering sets start a chain', () => {
    const v = turn(
      base,
      [card('a', 'draw2'), card('b', 'draw2'), card('a', 3), card('a', 4)],
      card('a', 'draw2', 1),
      { penalty: 2 },
    );
    const map = buildChainMap(v);
    expect(map.starters).toEqual([card('a', 'draw2'), card('b', 'draw2')]);
    expect(map.longestPlay).toBe(2);
    agree(v);
  });

  it('gives longestPlay 1 with only singles playable', () => {
    const v = turn(base, [card('a', 2), card('b', 7)], card('a', 9));
    expect(buildChainMap(v)).toMatchObject({ starters: [], longestPlay: 1 });
  });

  it('agrees with chainNext on 500 seeded Blitz turns', () => {
    const rng = seedRng(0x0c4a1);
    let compared = 0;
    let withChains = 0;
    for (let t = 0; t < 500; t++) {
      const v = randomTurn(rng, base);
      compared += agree(v);
      if (buildChainMap(v).starters.length > 0) withChains += 1;
    }
    // The sample must actually exercise chains, not only singles.
    expect(withChains).toBeGreaterThan(100);
    expect(compared).toBeGreaterThan(2000);
  });
});

describe('nextFromMap', () => {
  it('returns nothing past a chain whose first card is not a starter', () => {
    const map: ChainMap = {
      starters: [],
      links: { 1: { runUp: [2], runDown: [], set: [] }, 2: { runUp: [], runDown: [], set: [] } },
      longestPlay: 1,
    };
    expect(nextFromMap(map, [1], [1])).toEqual([]);
    expect(nextFromMap(map, [], [1])).toEqual([1]);
  });
});
