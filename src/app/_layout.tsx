import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { bakeGlowSprites } from '@/render/effects/glowSprites';
import { glowSpriteStore } from '@/render/effects/glowStore';
import { initAds } from '@/services/ads';
import { initAnalytics } from '@/services/analytics';
import { startAudio } from '@/services/audio';
import { initPurchases } from '@/services/purchases';
import { screenReaderKnown, watchScreenReader } from '@/services/screenReader';
import { initSentry, withSentry } from '@/services/sentry';
import { FakeAdHost } from '@/ui/ads/FakeAdHost';
import { FakeStoreHost } from '@/ui/ads/FakeStoreHost';
import { EquippedBackProvider } from '@/ui/progress/EquippedLook';
import { useScreenTracking } from '@/ui/screenTracking';
import { looks, useStore } from '@/ui/theme';
import { useAppFonts } from '@/ui/theme/fonts';

initSentry();
// Spec 0017 AC-7: after Sentry. Creates the PostHog client only once the player said yes.
initAnalytics();
// Spec 0010 AC-7: the runner reads it at each match start for the relaxed clock.
watchScreenReader();
SplashScreen.preventAutoHideAsync().catch(() => undefined);

/** The splash never waits longer than this, even if fonts hang (AC-11). */
const SPLASH_MAX_MS = 3000;
const BACKGROUND = looks.table.neonGrid.bg;

function RootLayout() {
  const fonts = useAppFonts();
  // `undefined` until the bake ran; sprites or `null` (shadow fallback) after.
  const baked = useStore(glowSpriteStore) !== undefined;
  const [timedOut, setTimedOut] = useState(false);
  // Spec 0010 AC-7: a deep linked match must not start before the relaxed clock answer.
  const [readerKnown, setReaderKnown] = useState(false);
  // Spec 0017 AC-11: `$screen` on every path or `replay` change (sends only after a yes).
  useScreenTracking();

  useEffect(() => {
    // Bakes the three glow sprites once; on failure cards use the shadow fallback (AC-5).
    bakeGlowSprites();
    void screenReaderKnown().then(() => setReaderKnown(true));
    const timer = setTimeout(() => setTimedOut(true), SPLASH_MAX_MS);
    return () => clearTimeout(timer);
  }, []);

  const ready = (fonts.ready && baked && readerKnown) || timedOut;

  useEffect(() => {
    if (!ready) return;
    SplashScreen.hideAsync().catch(() => undefined);
    // Spec 0012 AC-20: SFX decode after the splash and never gate play. Always resolves.
    void startAudio();
    // Spec 0018 AC-2, AC-3: count the session and start the consent info update after the
    // first screen renders. A second call does nothing.
    initAds();
    // Spec 0018 AC-10: the purchase listener, then the silent check.
    initPurchases();
  }, [ready]);

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={styles.root}>
      {/* Spec 0015 AC-14: the equipped card back everywhere, on the Neon Grid table. */}
      <EquippedBackProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: BACKGROUND },
            animation: 'fade',
          }}
        >
          {/* The match table: no swipe back mid match (spec 0004, AC-12). */}
          <Stack.Screen name="match" options={{ gestureEnabled: false }} />
          {/* The tutorial plays on the same table (spec 0013): no swipe back either. */}
          <Stack.Screen name="tutorial" options={{ gestureEnabled: false }} />
          {/* The consent card (spec 0017 AC-1): only its two buttons close it. */}
          <Stack.Screen
            name="consent"
            options={{ presentation: 'fullScreenModal', gestureEnabled: false, animation: 'fade' }}
          />
          {/* The character picker (spec 0008 AC-10). */}
          <Stack.Screen
            name="characters"
            options={{
              presentation: 'formSheet',
              sheetAllowedDetents: [0.6, 1],
              sheetGrabberVisible: true,
              sheetCornerRadius: 24,
              animation: 'default',
            }}
          />
          {/* Settings (spec 0014 AC-2): the same sheet as the character picker. */}
          <Stack.Screen
            name="settings"
            options={{
              presentation: 'formSheet',
              sheetAllowedDetents: [0.6, 1],
              sheetGrabberVisible: true,
              sheetCornerRadius: 24,
              animation: 'default',
            }}
          />
        </Stack>
        {/* Spec 0018 AC-17: the fake ad (Expo Go, the e2e build); draws nothing otherwise. */}
        <FakeAdHost />
        <FakeStoreHost />
      </EquippedBackProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BACKGROUND },
});

export default withSentry(RootLayout);
