import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { sendTestError, sentryEnabled, throwTestCrash } from '@/services/sentry';
import { Button } from '@/ui/Button';
import { GameText } from '@/ui/GameText';
import { color, space, useScale, useTheme } from '@/ui/theme';

const variant = String(Constants.expoConfig?.extra?.appVariant ?? 'development');
const showDevTools = variant !== 'production';

/**
 * Scaffold placeholder. Feature #7 (Home & match setup) replaces this screen.
 * The dev tools block is for the scaffold checks only and never ships in production.
 */
export default function Home() {
  const [status, setStatus] = useState<string | null>(null);
  const scale = useScale();
  const theme = useTheme();

  return (
    <SafeAreaView
      style={[
        styles.screen,
        { backgroundColor: theme.table.bg, paddingHorizontal: space[5] * scale },
      ]}
    >
      <View style={[styles.hero, { gap: space[2] * scale }]}>
        <GameText
          variant="hero"
          color={theme.cardBack.logo}
          glow={{ color: theme.cardBack.logo, radius: 12 }}
          accessibilityRole="header"
          style={styles.title}
        >
          BLITZ DECK
        </GameText>
        <GameText variant="label" color={color.ui.inkDim}>
          Scaffold build · {variant}
        </GameText>
      </View>

      {/* Temporary entry to the match table (spec 0004, AC-1). #7 replaces it. */}
      <View style={{ paddingBottom: space[5] * scale }}>
        <Button
          variant="primary"
          label="Play"
          testID="play-button"
          onPress={() => router.push({ pathname: '/match', params: { seats: '4' } })}
        />
      </View>

      {showDevTools && (
        <View style={{ gap: space[3] * scale, paddingBottom: space[5] * scale }}>
          <GameText variant="caption" color={color.ui.inkDim} style={styles.devHeading}>
            Scaffold checks
          </GameText>

          {/* Bot playtest at each difficulty (spec 0005, AC-13). #7 setup replaces these. */}
          {(['easy', 'normal', 'hard'] as const).map((difficulty) => (
            <Button
              key={difficulty}
              variant="secondary"
              label={`Play ${difficulty[0]?.toUpperCase()}${difficulty.slice(1)}`}
              testID={`play-${difficulty}`}
              onPress={() =>
                router.push({ pathname: '/match', params: { seats: '4', difficulty } })
              }
            />
          ))}

          <Button
            variant="primary"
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
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'space-between' },
  hero: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  title: { letterSpacing: 4 },
  devHeading: { textTransform: 'uppercase', letterSpacing: 2 },
});
