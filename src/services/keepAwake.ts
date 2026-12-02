import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';

/** The match table's own keep awake tag, so it never clears another screen's. */
const TAG = 'blitz-match';

/**
 * Keeps the screen awake while a match is playing (spec 0004, AC-12). A failure (for example
 * no activity on Android yet) only costs the screen staying on, so it is swallowed.
 */
export function setKeepAwake(on: boolean): void {
  const call = on ? activateKeepAwakeAsync(TAG) : deactivateKeepAwake(TAG);
  call.catch(() => undefined);
}
