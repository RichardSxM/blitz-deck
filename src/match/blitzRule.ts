// When the BLITZ! button lights on your turn (spec 0004 AC-7, spec 0007 AC-11). The button and
// the runner's `tapBlitz` both read this, so what lights is always what arms.

import type { PlayerView } from '@/engine';

import type { ChainMap } from './chainMap';

/**
 * True when some legal play on your turn leaves exactly 1 card. Classic: 2 cards and one
 * playable (a single leaves 1). Blitz adds chains on your `choose` turn: `longestPlay` from the
 * chain map reaches `hand.length − 1` (every shorter prefix of a run or set is legal too).
 * `chainMap` is null in Classic and outside `choose`, so both reduce to the 2 card rule.
 */
export function blitzLit(v: PlayerView, playableCount: number, chainMap: ChainMap | null): boolean {
  if (v.current !== v.seat || playableCount === 0) return false;
  const stage = v.turn.stage;
  if (stage !== 'choose' && stage !== 'drawnDecision') return false;
  const n = v.hand.length;
  if (n === 2) return true;
  return stage === 'choose' && chainMap !== null && n >= 2 && chainMap.longestPlay >= n - 1;
}
