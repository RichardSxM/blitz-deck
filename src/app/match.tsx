import { useLocalSearchParams, type ErrorBoundaryProps } from 'expo-router';

import { parseMatchParams } from '@/match/params';
import { useMatchRunner } from '@/match/useMatchRunner';
import { MatchCrashScreen } from '@/ui/match/ErrorPanel';
import { MatchScreen } from '@/ui/match/MatchScreen';
import { goHome } from '@/ui/navigation';
import { EquippedTableProvider } from '@/ui/progress/EquippedLook';
import { useMusicScene } from '@/ui/useMusicScene';

/**
 * `/match?seats=2|3|4&difficulty=easy|normal|hard&mode=classic|blitz&character=random|<id>&seed=<u32>`
 * (spec 0004, AC-1; spec 0005, AC-2; spec 0007, AC-5; spec 0008, AC-11). Swipe back is off in
 * `_layout.tsx`.
 */
export default function MatchRoute() {
  const params = useLocalSearchParams<{
    seats?: string;
    seed?: string;
    difficulty?: string;
    mode?: string;
    character?: string;
  }>();
  // Spec 0012 AC-9: the match loop, crash screen included (it is still the match screen).
  useMusicScene('match');
  const { seats, seed, difficulty, mode, character } = parseMatchParams(params);
  const runner = useMatchRunner(seats, difficulty, mode, seed, character);

  if (!runner) return null;
  const key = `${seats}:${difficulty}:${mode}:${character}:${String(seed)}`;
  return (
    <EquippedTableProvider>
      <MatchScreen key={key} runner={runner} onHome={goHome} />
    </EquippedTableProvider>
  );
}

/** A render crash on `/match` shows the same glitch panel (spec 0004, AC-14). */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return <MatchCrashScreen error={error} onNewMatch={() => void retry()} onHome={goHome} />;
}
