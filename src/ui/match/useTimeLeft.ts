/**
 * Active time left on the UI thread (spec 0010 AC-9, spec 0011 AC-10): the shared value every
 * draining visual reads (the clock ring and bar, the bomb's fuse and digits). It is updated each
 * frame from the runner's `MatchClock` through `activeLeft`, so it freezes on pause, and React
 * state never drives a frame.
 */
import { useEffect } from 'react';
import { useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';

import { activeLeft } from '@/render/activeClock';
import type { MatchClock } from '@/stores/matchStore';

/**
 * A shared value holding the active ms left until `deadline` (starting at `span`, so it reads
 * full until the first frame). `onFrame` runs on the UI thread after each update.
 */
export function useTimeLeft(
  deadline: number,
  span: number,
  clock: MatchClock,
  onFrame?: (left: number) => void,
): SharedValue<number> {
  const clockSV = useSharedValue(clock);
  const left = useSharedValue(span);

  useEffect(() => {
    clockSV.set(clock);
  }, [clock, clockSV]);

  useFrameCallback(() => {
    'worklet';
    const ms = activeLeft(clockSV.get(), performance.now(), deadline);
    left.set(ms);
    onFrame?.(ms);
  });
  return left;
}
