/**
 * The fake ad (spec 0018 AC-17): a full screen "Test ad" for Expo Go, the e2e build and Jest.
 * Mounted once in the root layout; it draws nothing unless the fake adapter shows an ad. Close is
 * enabled after 1 s. The reward ad also has "Get reward", which grants the reward, then closes.
 * Android back is swallowed, like a real full screen ad.
 */
import { useEffect, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  closeFakeAd,
  earnFakeReward,
  FAKE_AD_TITLE,
  FAKE_CLOSE_DELAY_MS,
  useFakeAd,
} from '@/services/adsFake';
import { Button } from '@/ui/Button';
import { GameText } from '@/ui/GameText';
import { Panel } from '@/ui/Panel';
import { color, space, useScale, useTheme } from '@/ui/theme';

export function FakeAdHost() {
  const format = useFakeAd();
  if (!format) return null;
  return <FakeAd rewarded={format === 'rewarded'} />;
}

function FakeAd({ rewarded }: { rewarded: boolean }) {
  const scale = useScale();
  const theme = useTheme();
  const [canClose, setCanClose] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setCanClose(true), FAKE_CLOSE_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <Modal visible animationType="fade" onRequestClose={() => undefined} statusBarTranslucent>
      <View testID="fake-ad" style={[styles.fill, { backgroundColor: theme.table.bg }]}>
        <SafeAreaView style={[styles.fill, styles.center, { paddingHorizontal: space[5] * scale }]}>
          <View style={styles.full}>
            <Panel>
              <GameText variant="title" align="center" accessibilityRole="header">
                {FAKE_AD_TITLE}
              </GameText>
              <GameText variant="body" align="center" color={color.ui.inkDim}>
                {rewarded
                  ? 'A fake reward ad. No real ad loads here.'
                  : 'A fake ad between matches.'}
              </GameText>
              <View style={{ gap: space[3] * scale }}>
                {rewarded && (
                  <Button
                    variant="primary"
                    label="Get reward"
                    accessibilityLabel="Get reward and close the test ad"
                    testID="fake-ad-reward"
                    onPress={earnFakeReward}
                  />
                )}
                <Button
                  variant="secondary"
                  label="Close"
                  accessibilityLabel="Close the test ad"
                  testID="fake-ad-close"
                  disabled={!canClose}
                  onPress={closeFakeAd}
                />
              </View>
            </Panel>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  full: { width: '100%' },
});
