import Constants from 'expo-constants';
import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { sendTestError, sentryEnabled, throwTestCrash } from '@/services/sentry';

const variant = String(Constants.expoConfig?.extra?.appVariant ?? 'development');
const showDevTools = variant !== 'production';

/**
 * Scaffold placeholder. Feature #7 (Home & match setup) replaces this screen.
 * The dev tools block is for the scaffold checks only and never ships in production.
 */
export default function Home() {
  const [status, setStatus] = useState<string | null>(null);

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.hero}>
        <Text style={styles.title} accessibilityRole="header">
          BLITZ DECK
        </Text>
        <Text style={styles.subtitle}>Scaffold build · {variant}</Text>
      </View>

      {showDevTools && (
        <View style={styles.devTools}>
          <Text style={styles.devHeading}>Scaffold checks</Text>

          <Link href="/dev/render-spike" asChild>
            <Pressable style={styles.button} testID="open-render-spike" accessibilityRole="button">
              <Text style={styles.buttonText}>Open render spike</Text>
            </Pressable>
          </Link>

          <Pressable
            style={styles.button}
            testID="sentry-test-error"
            accessibilityRole="button"
            onPress={() => {
              const id = sendTestError();
              setStatus(
                sentryEnabled
                  ? `Sent test error ${id ?? ''}`
                  : 'Sentry is off in dev mode (use a preview build)',
              );
            }}
          >
            <Text style={styles.buttonText}>Send Sentry test error</Text>
          </Pressable>

          <Pressable
            style={[styles.button, styles.danger]}
            testID="sentry-test-crash"
            accessibilityRole="button"
            onPress={throwTestCrash}
          >
            <Text style={styles.buttonText}>Throw test crash</Text>
          </Pressable>

          {status && <Text style={styles.status}>{status}</Text>}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 24, justifyContent: 'space-between' },
  hero: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  title: { color: '#F5F3FF', fontSize: 44, fontWeight: '900', letterSpacing: 4 },
  subtitle: { color: '#8B86A8', fontSize: 14 },
  devTools: { gap: 12, paddingBottom: 24 },
  devHeading: { color: '#8B86A8', fontSize: 12, textTransform: 'uppercase', letterSpacing: 2 },
  button: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#3B3363',
    backgroundColor: '#15122A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  danger: { borderColor: '#7A2E4A' },
  buttonText: { color: '#F5F3FF', fontSize: 16, fontWeight: '600' },
  status: { color: '#8B86A8', fontSize: 13, textAlign: 'center' },
});
