import { router, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { parseMatchParams } from '@/match/params';
import { useMatchRunner } from '@/match/useMatchRunner';
import { MatchScreen } from '@/ui/match/MatchScreen';

/** `/match?seats=2|3|4&seed=<u32>` (spec 0004, AC-1). Swipe back is off in `_layout.tsx`. */
export default function MatchRoute() {
  const params = useLocalSearchParams<{ seats?: string; seed?: string }>();
  const { seats, seed } = parseMatchParams(params);
  const runner = useMatchRunner(seats, seed);

  const goHome = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, []);

  if (!runner) return null;
  return <MatchScreen key={String(seats) + String(seed)} runner={runner} onHome={goHome} />;
}
