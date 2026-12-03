/**
 * Dev tools below Play on home (spec 0006, AC-8). Only rendered outside the production
 * variant: the design gallery, the render spike and the two Sentry checks.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { sendTestError, sentryEnabled, throwTestCrash } from '@/services/sentry';
import { Button } from '@/ui/Button';
import { GameText } from '@/ui/GameText';
import { color, space, useScale } from '@/ui/theme';

export function HomeDevTools() {
  const scale = useScale();
  const [status, setStatus] = useState<string | null>(null);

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
