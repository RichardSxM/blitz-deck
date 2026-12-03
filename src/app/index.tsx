import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';

import { reportError } from '@/services/sentry';
import type { Difficulty, MatchMode } from '@/stores/setupStore';
import { HomeScreen } from '@/ui/home/HomeScreen';

/**
 * `/` (spec 0006): the home screen. Play pushes `/match` with the lit setup and no seed (the
 * runner draws it). A tap burst pushes once: the guard reopens only when home regains focus,
 * or at once if the push throws (AC-6).
 */
export default function Home() {
  const pressed = useRef(false);

  useFocusEffect(
    useCallback(() => {
      pressed.current = false;
    }, []),
  );

  const onPlay = useCallback((seats: number, difficulty: Difficulty, mode: MatchMode) => {
    if (pressed.current) return;
    pressed.current = true;
    try {
      router.push({ pathname: '/match', params: { seats: String(seats), difficulty, mode } });
    } catch (error) {
      pressed.current = false;
      reportError(error, { area: 'home', action: 'play' });
    }
  }, []);

  return <HomeScreen onPlay={onPlay} />;
}
