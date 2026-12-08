/**
 * The consent card (spec 0017 AC-1, AC-2): one honest question at first launch, on the table
 * look, before anything else can be tapped. "Sure" and "No thanks" are the same variant and size,
 * so neither answer is nudged. Both share one guard, so a tap burst answers once. Android back is
 * swallowed: only the two buttons close it. The privacy link shows only once #19 sets its URL.
 * Each button plays `tap` (the `Button` default). Navigation stays in the route (`onDone`).
 */
import { useEffect, useRef } from 'react';
import { BackHandler, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { answerAnalytics } from '@/services/analytics';
import { isLegalUrl, LEGAL_URLS, openLegalPage } from '@/services/legal';
import { Button } from '@/ui/Button';
import { GameText } from '@/ui/GameText';
import { Panel } from '@/ui/Panel';
import { playPressCue } from '@/ui/pressCue';
import { color, size, space, useScale, useTheme } from '@/ui/theme';

export const CONSENT_TITLE = 'Help make Blitz Deck better?';
export const CONSENT_BODY =
  'Share anonymous gameplay stats, like matches, tutorial steps and settings. No name, no account, no ad tracking. You can change this any time in Settings.';
export const CONSENT_CRASH_LINE =
  'Crash reports are on to help fix bugs. You can turn them off in Settings.';

export function ConsentCard({ onDone }: { onDone: () => void }) {
  const scale = useScale();
  const theme = useTheme();
  const answered = useRef(false);
  const showPrivacy = isLegalUrl(LEGAL_URLS.privacy);

  // Only the two buttons close the card (AC-1).
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, []);

  const answer = (granted: boolean) => {
    if (answered.current) return;
    answered.current = true;
    // Writes the record at once; the SDK work finishes in the background and never throws.
    void answerAnalytics(granted);
    onDone();
  };

  return (
    <View testID="consent-card" style={[styles.fill, { backgroundColor: theme.table.bg }]}>
      <SafeAreaView
        style={[
          styles.fill,
          styles.center,
          { backgroundColor: theme.table.vignette, paddingHorizontal: space[5] * scale },
        ]}
      >
        <View style={styles.full}>
          <Panel>
            <GameText variant="heading" accessibilityRole="header">
              {CONSENT_TITLE}
            </GameText>
            <GameText variant="body" color={color.ui.ink}>
              {CONSENT_BODY}
            </GameText>
            <GameText variant="caption" color={color.ui.inkDim}>
              {CONSENT_CRASH_LINE}
            </GameText>
            {showPrivacy && (
              <Pressable
                testID="consent-privacy"
                accessibilityRole="link"
                accessibilityLabel="Privacy policy"
                onPress={() => {
                  playPressCue('tap');
                  void openLegalPage('privacy');
                }}
                style={({ pressed }) => [
                  styles.link,
                  {
                    minHeight: Math.max(size.hit.min, size.hit.min * scale),
                    opacity: pressed ? 0.6 : 1,
                  },
                ]}
              >
                <GameText variant="body" color={color.ui.ink} style={styles.underline}>
                  Privacy policy
                </GameText>
              </Pressable>
            )}
            <View style={{ gap: space[3] * scale, paddingTop: space[2] * scale }}>
              <Button
                variant="secondary"
                label="Sure"
                testID="consent-yes"
                onPress={() => answer(true)}
              />
              <Button
                variant="secondary"
                label="No thanks"
                testID="consent-no"
                onPress={() => answer(false)}
              />
            </View>
          </Panel>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  full: { width: '100%' },
  link: { justifyContent: 'center', alignSelf: 'flex-start' },
  underline: { textDecorationLine: 'underline' },
});
