// Spec 0012 AC-9: a screen names its music scene when it gains focus. Home, setup and the
// picker are `menu`, the match is `match`. Leaving the match focuses Home, which brings the menu
// loop back. Blur does nothing: the next focused screen sets the scene.

import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

import { setMusicScene, type MusicScene } from '@/services/audio';

export function useMusicScene(scene: MusicScene): void {
  useFocusEffect(
    useCallback(() => {
      setMusicScene(scene);
    }, [scene]),
  );
}
