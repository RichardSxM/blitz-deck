/**
 * The chain slide's steps (spec 0007, AC-6, Walking the chain map): pure worklets the hand's pan
 * runs on the UI thread, with no JS round trip per card. The engine stays the judge: the map
 * only ever offers what `chainNext` allows, and the runner sends the finished play.
 */
import type { CardId } from '@/engine';
import { nextFromMap, type ChainMap } from '@/match/chainMap';
import type { CardStateName } from '@/ui/theme';

/**
 * The chain after the thumb passes over `hit`. Moving back onto the second to last collected
 * card drops the last one; a card that legally extends the chain joins; anything else is
 * ignored. Returns the same array when nothing changed.
 */
export function slideStep(
  map: ChainMap,
  chain: readonly CardId[],
  hit: CardId | null,
  playable: readonly CardId[],
): readonly CardId[] {
  'worklet';
  const n = chain.length;
  if (hit === null || n === 0 || hit === chain[n - 1]) return chain;
  if (n >= 2 && hit === chain[n - 2]) return chain.slice(0, n - 1);
  if (chain.includes(hit)) return chain;
  if (nextFromMap(map, chain, playable).includes(hit)) return [...chain, hit];
  return chain;
}

/**
 * Each card's state while a chain is collected (AC-6): collected cards `selected`, cards that
 * would extend it `playable`, the rest `rest`.
 */
export function chainStates(
  map: ChainMap,
  chain: readonly CardId[],
  playable: readonly CardId[],
): Map<CardId, CardStateName> {
  const states = new Map<CardId, CardStateName>();
  for (const id of nextFromMap(map, chain, playable)) states.set(id, 'playable');
  for (const id of chain) states.set(id, 'selected');
  return states;
}
