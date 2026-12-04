/**
 * The match table's card layer (spec 0004): opponents, piles, your hand and the cards in
 * flight, in the 390 × 844 design space. It owns the timeline for its runner and subscribes it
 * to the runner's event batches. Moves go through the runner, never `apply`.
 */
import { useEffect, useState } from 'react';

import type { MatchRunner } from '@/match/runner';

import { Flights } from './Flights';
import { Hand } from './Hand';
import { Opponents } from './Opponents';
import { Piles } from './Piles';
import { createTimeline } from './timeline';

export function Table({ runner }: { runner: MatchRunner }) {
  const [timeline] = useState(() =>
    createTimeline({
      now: () => performance.now(),
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
    }),
  );

  useEffect(() => {
    const unsubscribe = runner.subscribe(timeline.ingest);
    return () => {
      unsubscribe();
      timeline.dispose();
    };
  }, [runner, timeline]);

  return (
    <>
      <Opponents runner={runner} timeline={timeline} />
      <Piles runner={runner} timeline={timeline} />
      <Hand runner={runner} timeline={timeline} />
      <Flights timeline={timeline} />
    </>
  );
}
