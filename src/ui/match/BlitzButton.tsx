/**
 * The BLITZ! button (spec 0004, AC-7, `blitz-button`). It lights on your turn with 2 cards and
 * one playable (a tap arms the call), and wakes when your BLITZ! window is open with 1 card
 * left (a tap calls it at once). The runner decides what a tap does.
 */
import type { MatchRunner } from '@/match/runner';
import { useMatchStore } from '@/stores/matchStore';
import { Button } from '@/ui/Button';

export function useBlitzState(): { lit: boolean; late: boolean; armed: boolean } {
  return useMatchStore((s) => {
    const v = s.view;
    if (!v || s.status !== 'playing') return NONE;
    const deciding = v.turn.stage === 'choose' || v.turn.stage === 'drawnDecision';
    const lit =
      v.current === 0 && deciding && v.hand.length === 2 && (s.hints?.playable.length ?? 0) > 0;
    const late =
      v.hand.length === 1 && !v.calledBlitz && v.blitzDeadlines.some((w) => w.seat === 0);
    if (!lit && !late && !s.blitzArmed) return NONE;
    return pick(lit, late, s.blitzArmed);
  });
}

const NONE = { lit: false, late: false, armed: false };
const CACHE = new Map<number, { lit: boolean; late: boolean; armed: boolean }>();

/** Stable objects per combination, so the store selector does not re-render every publish. */
function pick(lit: boolean, late: boolean, armed: boolean) {
  const key = (lit ? 1 : 0) | (late ? 2 : 0) | (armed ? 4 : 0);
  let value = CACHE.get(key);
  if (!value) {
    value = { lit, late, armed };
    CACHE.set(key, value);
  }
  return value;
}

export function BlitzButton({ runner }: { runner: MatchRunner }) {
  const { lit, late, armed } = useBlitzState();
  const enabled = lit || late || armed;
  return (
    <Button
      variant="blitz"
      label="BLITZ!"
      accessibilityLabel={armed ? 'BLITZ!, armed' : 'BLITZ!'}
      disabled={!enabled}
      testID="blitz-button"
      onPress={() => runner.tapBlitz(performance.now())}
    />
  );
}
