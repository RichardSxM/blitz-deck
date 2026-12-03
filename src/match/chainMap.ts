// The chain map (spec 0007, AC-9, Walking the chain map): which cards can follow which, built
// from the engine's `chainNext` each time you get a `choose` turn with chains on. The hand's
// slide walks it on the UI thread, so the functions it calls here are worklets.

import { cardOf, chainNext, legalPlays } from '@/engine';
import type { CardId, PlayerView } from '@/engine';

export type ChainKind = 'runUp' | 'runDown' | 'set';

export interface ChainLinks {
  /** Same color, number one higher. */
  runUp: CardId[];
  /** Same color, number one lower. */
  runDown: CardId[];
  /** Same number or same colored action type, any color (a second copy included). */
  set: CardId[];
}

export interface ChainMap {
  /** Playable cards that can begin a chain of 2 or more, in hand order. */
  starters: CardId[];
  /** One entry for every card in your hand. */
  links: Record<CardId, ChainLinks>;
  /** The longest play this turn: the longest run walk or largest set group with a starter. */
  longestPlay: number;
}

/**
 * Your view with `card` as the top card and nothing pending, so the engine's own `chainNext`
 * lists every card that keeps a 2 card chain starting at `card`. Links must hold for cards that
 * cannot start a chain themselves (a7 in a5 a6 a7 on an a4), because the walk reads `links` of
 * the last collected card; starters and playability still come from your real view.
 */
function asChainStart(v: PlayerView, card: CardId): PlayerView {
  const color = cardOf(card).color ?? v.activeColor;
  return {
    ...v,
    current: v.seat,
    topCard: card,
    activeColor: color,
    penalty: null,
    drawnCard: null,
    turn: { stage: 'choose', deadline: v.turn.deadline },
  };
}

function linksFor(v: PlayerView, card: CardId): ChainLinks {
  const links: ChainLinks = { runUp: [], runDown: [], set: [] };
  const me = cardOf(card);
  if (me.color === null) return links;
  for (const id of chainNext(asChainStart(v, card), [card])) {
    const other = cardOf(id);
    if (typeof me.face === 'number' && typeof other.face === 'number' && other.color === me.color) {
      if (other.face === me.face + 1) {
        links.runUp.push(id);
        continue;
      }
      if (other.face === me.face - 1) {
        links.runDown.push(id);
        continue;
      }
    }
    links.set.push(id);
  }
  return links;
}

/** How many cards a run walk from `start` reaches going `kind` (any copy of each step will do). */
function runLength(links: Record<CardId, ChainLinks>, start: CardId, kind: ChainKind): number {
  let length = 1;
  let at = links[start]?.[kind][0];
  while (at !== undefined) {
    length += 1;
    at = links[at]?.[kind][0];
  }
  return length;
}

/** Builds your chain map. Pure; reads only your own view (Security model). */
export function buildChainMap(v: PlayerView): ChainMap {
  const links: Record<CardId, ChainLinks> = {};
  for (const id of v.hand) links[id] = linksFor(v, id);
  const starters = legalPlays(v).playable.filter((id) => chainNext(v, [id]).length > 0);
  let longestPlay = 1;
  for (const s of starters) {
    const own = links[s];
    if (!own) continue;
    longestPlay = Math.max(
      longestPlay,
      runLength(links, s, 'runUp'),
      runLength(links, s, 'runDown'),
      own.set.length + 1,
    );
  }
  return { starters, links, longestPlay };
}

/** Which kind a chain of 2 or more is, fixed by its second card. */
function kindOf(links: ChainLinks, second: CardId): ChainKind {
  'worklet';
  if (links.runUp.includes(second)) return 'runUp';
  if (links.runDown.includes(second)) return 'runDown';
  return 'set';
}

/**
 * The cards that legally extend `chain` (Walking the chain map), from the map alone. An empty
 * chain returns `playable` (every card that can be played at all). Agrees with `chainNext`.
 */
export function nextFromMap(
  map: ChainMap,
  chain: readonly CardId[],
  playable: readonly CardId[],
): CardId[] {
  'worklet';
  if (chain.length === 0) return [...playable];
  const first = chain[0] as CardId;
  const own = map.links[first];
  if (!own || !map.starters.includes(first)) return [];
  if (chain.length === 1) return [...own.runUp, ...own.runDown, ...own.set];
  const kind = kindOf(own, chain[1] as CardId);
  const last = map.links[chain[chain.length - 1] as CardId];
  if (!last) return [];
  return last[kind].filter((id) => !chain.includes(id));
}
