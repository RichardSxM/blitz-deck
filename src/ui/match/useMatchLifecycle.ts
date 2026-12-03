/**
 * The match screen's ties to the device (spec 0004, AC-12):
 *  - the Android back button opens the pause overlay (and goes home once the match is over or
 *    broken, so it never traps you);
 *  - the app leaving `active` (iOS `inactive` included) pauses; the runner makes repeats a no op;
 *  - the screen stays awake only while the match is dealing or playing.
 */
import { useEffect } from 'react';
import { AppState, BackHandler } from 'react-native';

import type { MatchRunner } from '@/match/runner';
import { setKeepAwake } from '@/services/keepAwake';
import { matchStore, useMatchStore } from '@/stores/matchStore';

export function useMatchLifecycle(runner: MatchRunner, onHome: () => void): void {
  const awake = useMatchStore((s) => s.status === 'playing' || s.status === 'dealing');

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      const { status } = matchStore.getState();
      if (status === 'over' || status === 'error') onHome();
      else runner.pause('back');
      return true;
    });
    const app = AppState.addEventListener('change', (state) => {
      if (state !== 'active') runner.pause('appState');
    });
    return () => {
      back.remove();
      app.remove();
    };
  }, [runner, onHome]);

  useEffect(() => {
    setKeepAwake(awake);
  }, [awake]);

  useEffect(() => () => setKeepAwake(false), []);
}
