import { router, useLocalSearchParams, type ErrorBoundaryProps } from 'expo-router';

import { parseMatchParams } from '@/match/params';
import { useMatchRunner } from '@/match/useMatchRunner';
import { MatchCrashScreen } from '@/ui/match/ErrorPanel';
import { MatchScreen } from '@/ui/match/MatchScreen';

function goHome() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/**
 * `/match?seats=2|3|4&difficulty=easy|normal|hard&mode=classic|blitz&seed=<u32>` (spec 0004,
 * AC-1; spec 0005, AC-2; spec 0007, AC-5). Swipe back is off in `_layout.tsx`.
 */
export default function MatchRoute() {
  const params = useLocalSearchParams<{
    seats?: string;
    seed?: string;
    difficulty?: string;
    mode?: string;
  }>();
  const { seats, seed, difficulty, mode } = parseMatchParams(params);
  const runner = useMatchRunner(seats, difficulty, mode, seed);

  if (!runner) return null;
  const key = `${seats}:${difficulty}:${mode}:${String(seed)}`;
  return <MatchScreen key={key} runner={runner} onHome={goHome} />;
}

/** A render crash on `/match` shows the same glitch panel (spec 0004, AC-14). */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return <MatchCrashScreen error={error} onNewMatch={() => void retry()} onHome={goHome} />;
}
