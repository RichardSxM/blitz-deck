// Their music first (spec 0012, AC-10): asks the local `OtherAudio` module whether another app
// is playing audio. iOS only in v1. Android answers no (its `isMusicActive` counts our own SFX;
// revisit under #20), and so do Expo Go and Jest, where the module is missing.

import { Platform } from 'react-native';

import OtherAudio from '../../modules/other-audio';

/** True while another app plays audio (iOS). Never throws; false when unknown. */
export function isOtherAudioPlaying(): boolean {
  if (Platform.OS !== 'ios' || !OtherAudio) return false;
  try {
    return OtherAudio.isOtherAudioPlaying();
  } catch {
    return false;
  }
}
