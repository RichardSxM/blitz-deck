import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';

import { reportError } from '@/services/sentry';
import type { CharacterPick, Difficulty, MatchMode } from '@/stores/setupStore';
import { tutorialStore } from '@/stores/tutorialStore';
import { HomeScreen } from '@/ui/home/HomeScreen';
import { maybeShowConsentForm } from '@/services/ads';
import { needsConsent } from '@/services/analytics';
import { presentConsentIfNeeded } from '@/ui/privacy/consentGate';
import { useMusicScene } from '@/ui/useMusicScene';

/**
 * `/` (spec 0006): the home screen. Play pushes `/match` with the lit setup and no seed (the
 * runner draws it). A tap burst pushes once: the guard reopens only when home regains focus,
 * or at once if the push throws (AC-6). Until the tutorial is done (finished or skipped), Play
 * opens `/tutorial` instead (spec 0013 AC-11). On first focus it presents the consent card when
 * the privacy record needs an answer (spec 0017 AC-1).
 */
export default function Home() {
  const pressed = useRef(false);
  // Spec 0012 AC-9: Home and setup loop the menu music.
  useMusicScene('menu');

  useFocusEffect(
    useCallback(() => {
      pressed.current = false;
      // Spec 0017 AC-1: the consent card comes first, holding the guard so nothing else opens.
      const cardOpening = presentConsentIfNeeded(pressed, () => router.push('/consent'));
      // Spec 0018 AC-3: Google's ad consent form, from session 2, only with no card pending.
      // A skipped focus keeps the session's one try (closing the card refocuses Home).
      if (!cardOpening && !needsConsent() && !pressed.current) void maybeShowConsentForm();
    }, []),
  );

  const onPlay = useCallback(
    (seats: number, difficulty: Difficulty, mode: MatchMode, character: CharacterPick) => {
      if (pressed.current) return;
      pressed.current = true;
      try {
        if (tutorialStore.getState().status !== 'done') {
          router.push('/tutorial');
          return;
        }
        router.push({
          pathname: '/match',
          params: { seats: String(seats), difficulty, mode, character },
        });
      } catch (error) {
        pressed.current = false;
        reportError(error, { area: 'home', action: 'play' });
      }
    },
    [],
  );

  // The picker sheet (spec 0008 AC-9, AC-10). Shares the Play guard, so a burst opens one.
  const onPickCharacter = useCallback(() => {
    if (pressed.current) return;
    pressed.current = true;
    try {
      router.push('/characters');
    } catch (error) {
      pressed.current = false;
      reportError(error, { area: 'home', action: 'characters' });
    }
  }, []);

  // Spec 0013 AC-15: the drill list. Shares the Play guard too.
  const onHowToPlay = useCallback(() => {
    if (pressed.current) return;
    pressed.current = true;
    try {
      router.push({ pathname: '/tutorial', params: { replay: '1' } });
    } catch (error) {
      pressed.current = false;
      reportError(error, { area: 'home', action: 'howToPlay' });
    }
  }, []);

  // Spec 0014 AC-1: the Settings sheet. Shares the Play guard too.
  const onOpenSettings = useCallback(() => {
    if (pressed.current) return;
    pressed.current = true;
    try {
      router.push('/settings');
    } catch (error) {
      pressed.current = false;
      reportError(error, { area: 'home', action: 'settings' });
    }
  }, []);

  // Spec 0015 AC-10: the profile screen from the level badge. Shares the Play guard too.
  const onOpenProfile = useCallback(() => {
    if (pressed.current) return;
    pressed.current = true;
    try {
      router.push('/profile');
    } catch (error) {
      pressed.current = false;
      reportError(error, { area: 'home', action: 'profile' });
    }
  }, []);

  return (
    <HomeScreen
      onPlay={onPlay}
      onPickCharacter={onPickCharacter}
      onHowToPlay={onHowToPlay}
      onOpenSettings={onOpenSettings}
      onOpenProfile={onOpenProfile}
    />
  );
}
