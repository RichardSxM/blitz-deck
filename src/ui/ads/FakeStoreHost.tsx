/**
 * The fake purchase sheet (spec 0018 AC-17) for Expo Go, the e2e build and Jest. Mounted once in
 * the root layout; it draws nothing unless the fake store has a purchase waiting. Buy completes
 * it, Pending approves it 5 s later through the listener, and Cancel ends it with no change.
 */
import { Modal, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { chooseFakeStore, FAKE_PRICE, useFakeStoreSheetOpen } from '@/services/purchasesFake';
import { Button } from '@/ui/Button';
import { GameText } from '@/ui/GameText';
import { Panel } from '@/ui/Panel';
import { color, space, useScale, useTheme } from '@/ui/theme';

export function FakeStoreHost() {
  const open = useFakeStoreSheetOpen();
  const scale = useScale();
  const theme = useTheme();
  if (!open) return null;
  return (
    <Modal
      visible
      transparent
      animationType="slide"
      onRequestClose={() => chooseFakeStore('cancel')}
      statusBarTranslucent
    >
      <View
        testID="fake-store"
        style={[styles.fill, styles.end, { backgroundColor: theme.table.vignette }]}
      >
        <SafeAreaView edges={['bottom']} style={[styles.full, { padding: space[4] * scale }]}>
          <Panel>
            <GameText variant="heading" accessibilityRole="header">
              Test store
            </GameText>
            <GameText variant="body" color={color.ui.inkDim}>
              {`Remove ads, ${FAKE_PRICE}. No real money moves here.`}
            </GameText>
            <View style={{ gap: space[3] * scale }}>
              <Button
                variant="primary"
                label="Buy"
                accessibilityLabel={`Buy Remove ads for ${FAKE_PRICE}`}
                testID="fake-store-buy"
                onPress={() => chooseFakeStore('buy')}
              />
              <Button
                variant="secondary"
                label="Ask to buy (pending)"
                accessibilityLabel="Make the purchase pending, approved in 5 seconds"
                testID="fake-store-pending"
                onPress={() => chooseFakeStore('pending')}
              />
              <Button
                variant="secondary"
                label="Cancel"
                accessibilityLabel="Cancel the purchase"
                testID="fake-store-cancel"
                onPress={() => chooseFakeStore('cancel')}
              />
            </View>
          </Panel>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  end: { justifyContent: 'flex-end' },
  full: { width: '100%' },
});
