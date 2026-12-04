// Whether a screen reader is on (spec 0010 AC-7), as a cached boolean the match runner reads at
// each session start. `watchScreenReader` runs once at app start: it asks `AccessibilityInfo`
// and then follows `screenReaderChanged`, so a read never waits on a promise. The root layout
// holds the splash until `screenReaderKnown()` settles, so no match starts before the answer.

import { AccessibilityInfo } from 'react-native';

let enabled = false;
let watching = false;
let known = false;
let markKnown: () => void = () => undefined;
const knownPromise = new Promise<void>((resolve) => {
  markKnown = resolve;
});

function learn(on: boolean): void {
  enabled = on;
  known = true;
  markKnown();
}

/** Starts following the screen reader setting. Safe to call more than once. */
export function watchScreenReader(): void {
  if (watching) return;
  watching = true;
  AccessibilityInfo.addEventListener('screenReaderChanged', learn);
  AccessibilityInfo.isScreenReaderEnabled()
    .then((on) => {
      // A change event that landed first is newer than this answer.
      if (!known) learn(on);
    })
    .catch(() => {
      known = true;
      markKnown();
    });
}

/** The cached answer: false until the first answer arrives. */
export function screenReaderOn(): boolean {
  return enabled;
}

/** Settles once the first answer (or a change) has arrived, or the native call failed. */
export function screenReaderKnown(): Promise<void> {
  return knownPromise;
}
