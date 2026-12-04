// The UI thread clock offset (spec 0009 AC-5). Hand taps are stamped with `performance.now()` on
// the UI thread at touch down; the runner reads every other time on the JS thread. The two clocks
// may not share an origin, so at match start we measure the offset with round trips: JS sends a
// worklet to the UI thread, which reads its clock and sends it back. For the quickest trip the UI
// reading sits closest to the trip's midpoint, so offset = JS midpoint − UI reading.

import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';

/** Round trips taken; the shortest one wins. */
export const CALIBRATION_TRIPS = 5;

/** One trip's result: the JS send and receive times and the UI reading in between. */
export interface ClockTrip {
  sentMs: number;
  uiMs: number;
  receivedMs: number;
}

/** The offset (JS time minus UI time) from the shortest trip; 0 with none. Pure, for tests. */
export function offsetFromTrips(trips: readonly ClockTrip[]): number {
  let best: ClockTrip | null = null;
  for (const t of trips) {
    if (!best || t.receivedMs - t.sentMs < best.receivedMs - best.sentMs) best = t;
  }
  if (!best) return 0;
  return (best.sentMs + best.receivedMs) / 2 - best.uiMs;
}

/** Measures the offset with `CALIBRATION_TRIPS` round trips, one after another. */
export function calibrateUiClock(done: (offsetMs: number) => void): void {
  const trips: ClockTrip[] = [];
  let sentMs = 0;

  const received = (uiMs: number): void => {
    trips.push({ sentMs, uiMs, receivedMs: performance.now() });
    if (trips.length >= CALIBRATION_TRIPS) done(offsetFromTrips(trips));
    else send();
  };

  const send = (): void => {
    sentMs = performance.now();
    scheduleOnUI(() => {
      'worklet';
      scheduleOnRN(received, performance.now());
    });
  };

  send();
}
