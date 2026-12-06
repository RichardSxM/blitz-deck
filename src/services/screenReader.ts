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
const changeListeners = new Set<(on: boolean) => void>();

function learn(on: boolean): void {
  const changed = !known || on !== enabled;
  enabled = on;
  known = true;
  markKnown();
  if (changed) for (const fn of changeListeners) fn(on);
}

/**
 * Calls `fn` whenever the screen reader turns on or off (spec 0012 AC-13), and at once with the
 * current value when it is already known. Returns the unsubscribe.
 */
export function onScreenReaderChange(fn: (on: boolean) => void): () => void {
  changeListeners.add(fn);
  if (known) fn(enabled);
  return () => void changeListeners.delete(fn);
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

/**
 * Speaks `text` through the screen reader when one is on (spec 0013 AC-16). Does nothing
 * otherwise, so callers never check first.
 */
export function announce(text: string): void {
  if (!enabled || text.length === 0) return;
  AccessibilityInfo.announceForAccessibility(text);
}

/** Settles once the first answer (or a change) has arrived, or the native call failed. */
export function screenReaderKnown(): Promise<void> {
  return knownPromise;
}
