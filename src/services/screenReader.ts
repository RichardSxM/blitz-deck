// Whether a screen reader is on (spec 0010 AC-7), as a cached boolean the match runner reads at
// each session start. `watchScreenReader` runs once at app start: it asks `AccessibilityInfo`
// and then follows `screenReaderChanged`, so a read never waits on a promise.

import { AccessibilityInfo } from 'react-native';

let enabled = false;
let watching = false;

/** Starts following the screen reader setting. Safe to call more than once. */
export function watchScreenReader(): void {
  if (watching) return;
  watching = true;
  AccessibilityInfo.addEventListener('screenReaderChanged', (on) => {
    enabled = on;
  });
  AccessibilityInfo.isScreenReaderEnabled()
    .then((on) => {
      enabled = on;
    })
    .catch(() => undefined);
}

/** The cached answer: false until the first answer arrives. */
export function screenReaderOn(): boolean {
  return enabled;
}
