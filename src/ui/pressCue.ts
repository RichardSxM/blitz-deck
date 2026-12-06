/**
 * The UI press cues (spec 0012, AC-17), shared by `Button` and `ChoiceChips`: `tap` plays
 * `ui.tap` with a `tick` haptic, `go` (the Play button) plays `ui.go` with a `medium` haptic,
 * and `none` is silent. The audio and haptics services gate on the prefs and never throw.
 */
import { playCue } from '@/services/audio';
import { haptic } from '@/services/haptics';

export type PressCue = 'tap' | 'go' | 'none';

export function playPressCue(cue: PressCue): void {
  if (cue === 'none') return;
  if (cue === 'go') {
    playCue('ui.go');
    haptic('medium');
  } else {
    playCue('ui.tap');
    haptic('tick');
  }
}
