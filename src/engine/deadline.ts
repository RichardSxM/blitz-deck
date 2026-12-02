import type { MatchState } from './types';

/**
 * The earliest pending deadline: slam window close, BLITZ! windows, the bomb, the turn
 * clock, and the match cap. Deadlines still waiting for `settle` (null) are ignored, so this
 * is null only once the match is over. The runner sends `tick` at exactly this time.
 */
export function nextDeadline(state: MatchState): number | null {
  if (state.phase === 'over') return null;
  let earliest = state.rules.matchCapMs;
  const consider = (t: number | null | undefined): void => {
    if (t != null && t < earliest) earliest = t;
  };
  consider(state.slamWindow?.closesAt);
  for (const w of state.blitzWindows) consider(w.deadline);
  consider(state.bomb?.explodesAt);
  consider(state.turn.deadline);
  return earliest;
}
