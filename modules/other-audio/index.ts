// The `OtherAudio` local module (spec 0012, AC-10), iOS only in v1. It is null wherever the
// native side is missing: Expo Go, Android, Jest. Call it through `src/services/otherAudio.ts`.
import { requireOptionalNativeModule } from 'expo';

export interface OtherAudioModule {
  /** iOS `AVAudioSession.secondaryAudioShouldBeSilencedHint`. Synchronous. */
  isOtherAudioPlaying(): boolean;
}

export default requireOptionalNativeModule<OtherAudioModule>('OtherAudio');
