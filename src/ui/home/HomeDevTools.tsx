/**
 * Dev tools below Play on home (spec 0006, AC-8). Only rendered outside the production
 * variant: the design gallery, the render spike, the two Sentry checks, Reset profile
 * (spec 0015 AC-19), which restores the default profile record, and Level down / Level up,
 * which jump the profile to the start of the next level (`setLevelForDev`), and the ad pacing
 * controls (spec 0018 AC-17).
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { sendTestError, sentryEnabled, throwTestCrash } from '@/services/sentry';
import { levelOf } from '@/match/progression';
import { profileStore, useProfile } from '@/stores/profileStore';
import { Button } from '@/ui/Button';
import { GameText } from '@/ui/GameText';
import { color, space, useScale } from '@/ui/theme';

export function HomeDevTools() {
  const scale = useScale();
  const [status, setStatus] = useState<string | null>(null);
  const level = useProfile((s) => levelOf(s.xp));

  const setLevel = (next: number) => {
    profileStore.getState().setLevelForDev(next);
    setStatus(`Profile set to level ${next}`);
  };

  return (
    <View
      testID="home-dev-tools"
      style={{ gap: space[3] * scale, paddingBottom: space[5] * scale }}
    >
      <GameText variant="caption" color={color.ui.inkDim} align="center">
        Dev tools (not in the store build)
      </GameText>
      <Button
        variant="secondary"
        label="Open design gallery"
        testID="open-design-gallery"
        onPress={() => router.push('/dev/design-gallery')}
      />
      <Button
        variant="secondary"
        label="Open render spike"
        testID="open-render-spike"
        onPress={() => router.push('/dev/render-spike')}
      />
      <Button
        variant="secondary"
        label="Open ad pacing"
        testID="open-dev-ads"
        onPress={() => router.push('/dev/ads')}
      />
      <Button
        variant="secondary"
        label="Send Sentry test error"
        testID="sentry-test-error"
        onPress={() => {
          const id = sendTestError();
          setStatus(
            sentryEnabled
              ? `Sent test error ${id ?? ''}`
              : 'Sentry is off in dev mode (use a preview build)',
          );
        }}
      />
      <Button
        variant="secondary"
        label="Reset profile"
        testID="dev-reset-profile"
        onPress={() => {
          profileStore.getState().resetForDev();
          setStatus('Profile reset to level 1');
        }}
      />
      <View style={{ flexDirection: 'row', gap: space[3] * scale }}>
        <View style={{ flex: 1 }}>
          <Button
            variant="secondary"
            label="Level down"
            testID="dev-level-down"
            disabled={level <= 1}
            onPress={() => setLevel(level - 1)}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            variant="secondary"
            label="Level up"
            testID="dev-level-up"
            onPress={() => setLevel(level + 1)}
          />
        </View>
      </View>
      <Button
        variant="secondary"
        label="Throw test crash"
        testID="sentry-test-crash"
        onPress={throwTestCrash}
      />
      {status && (
        <GameText variant="caption" color={color.ui.inkDim} align="center">
          {status}
        </GameText>
      )}
    </View>
  );
}
