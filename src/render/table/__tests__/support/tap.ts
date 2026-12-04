// A finished tap on a Gesture Handler tap gesture, by its gesture testID (spec 0009 AC-5: hand
// cards and the draw pile are tap gestures stamped at touch down, not pressables).
import { act } from '@testing-library/react-native';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

/** True under Jest's modern fake timers (their `setTimeout` carries the fake clock). */
function timersFaked(): boolean {
  return 'clock' in (globalThis.setTimeout as unknown as Record<string, unknown>);
}

/**
 * The worklets mock hops to JS (`scheduleOnRN`) through a microtask, which fake timers also
 * hold back, so under fake timers the pending ticks run before this returns.
 */
export async function tapGesture(testID: string): Promise<void> {
  await act(async () => {
    fireGestureHandler(getByGestureTestId(testID), [
      { state: State.BEGAN },
      { state: State.ACTIVE },
      { state: State.END },
    ]);
    if (timersFaked()) jest.advanceTimersByTime(0);
  });
}
