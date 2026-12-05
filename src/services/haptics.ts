// Haptics (spec 0012, AC-6): seven levels mapped onto expo-haptics per platform. A call within
// HAPTIC_GAP_MS of the last one fires only if it is stronger, so a burst never turns to mush.
// Nothing is buffered or delayed. With `hapticsOn` false nothing fires. Works whatever state
// audio is in.

import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

import { HAPTIC_GAP_MS } from '@/services/audio/mix';
import { addBreadcrumb } from '@/services/sentry';
import { settingsStore } from '@/stores/settingsStore';

export type HapticLevel = 'tick' | 'light' | 'medium' | 'heavy' | 'success' | 'warning' | 'error';

/** Strength order (AC-6): tick < light < medium < success < warning < error < heavy. */
const STRENGTH: Record<HapticLevel, number> = {
  tick: 0,
  light: 1,
  medium: 2,
  success: 3,
  warning: 4,
  error: 5,
  heavy: 6,
};

export const HAPTIC_LEVELS = Object.keys(STRENGTH) as HapticLevel[];

const ANDROID: Record<HapticLevel, Haptics.AndroidHaptics> = {
  tick: Haptics.AndroidHaptics.Clock_Tick,
  light: Haptics.AndroidHaptics.Keyboard_Tap,
  medium: Haptics.AndroidHaptics.Virtual_Key,
  heavy: Haptics.AndroidHaptics.Long_Press,
  success: Haptics.AndroidHaptics.Confirm,
  warning: Haptics.AndroidHaptics.Reject,
  error: Haptics.AndroidHaptics.Reject,
};

function fireIos(level: HapticLevel): Promise<void> {
  switch (level) {
    case 'tick':
      return Haptics.selectionAsync();
    case 'light':
      return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    case 'medium':
      return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    case 'heavy':
      return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    case 'success':
      return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    case 'warning':
      return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    case 'error':
      return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  }
}

let lastAt = Number.NEGATIVE_INFINITY;
let lastLevel: HapticLevel = 'tick';
let logged = false;

function onError(error: unknown) {
  if (logged) return;
  logged = true;
  addBreadcrumb('haptics', 'haptic failed', { error: String(error) });
}

/** Fires one haptic now, or drops it (prefs off, or a weaker one inside the gap). */
export function haptic(level: HapticLevel, now: number = performance.now()): void {
  if (!settingsStore.getState().hapticsOn) return;
  if (now - lastAt < HAPTIC_GAP_MS && STRENGTH[level] <= STRENGTH[lastLevel]) return;
  lastAt = now;
  lastLevel = level;
  try {
    const call =
      Platform.OS === 'android'
        ? Haptics.performAndroidHapticsAsync(ANDROID[level])
        : fireIos(level);
    call.catch(onError);
  } catch (error) {
    onError(error);
  }
}

/** Test only: forget the last fired haptic. */
export function resetHapticsForTests(): void {
  lastAt = Number.NEGATIVE_INFINITY;
  lastLevel = 'tick';
  logged = false;
}
