/**
 * Skip (spec 0013 AC-13): on a first run a Skip control sits in the top corner across from the
 * pause button. It holds the clock and opens a confirm panel; Skip ends the tutorial into the
 * real match, Keep learning closes the panel and releases the hold. Replays have no Skip.
 */
import { StyleSheet, View } from 'react-native';

import { PAUSE } from '@/render/table/layout';
import { useCoach } from '@/stores/coachStore';
import { useMatchStore } from '@/stores/matchStore';
import { Button } from '@/ui/Button';
import { GameText } from '@/ui/GameText';
import { Panel } from '@/ui/Panel';
import { space, useScale, useTheme } from '@/ui/theme';

const SKIP_WIDTH = 88;

export const SKIP_QUESTION = 'Skip the tutorial? You can replay it from Home anytime.';

export function SkipControl({ onSkip }: { onSkip: () => void }) {
  const scale = useScale();
  const first = useCoach((s) => s.mode === 'first');
  // Hidden while a panel covers the table, and while paused (the pause overlay has its own).
  const open = useCoach((s) => s.panel === 'none' || s.panel === 'fail');
  const playing = useMatchStore((s) => s.overlay !== 'pause' && s.overlay !== 'error');
  if (!first || !open || !playing) return null;
  return (
    <View
      style={[
        styles.abs,
        { right: PAUSE.x * scale, top: PAUSE.y * scale, width: SKIP_WIDTH * scale },
      ]}
    >
      <Button
        variant="secondary"
        label="Skip"
        accessibilityLabel="Skip the tutorial"
        testID="tutorial-skip"
        onPress={onSkip}
      />
    </View>
  );
}

export function SkipConfirmPanel({
  onConfirm,
  onCancel,
}: {
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const scale = useScale();
  const theme = useTheme();
  const open = useCoach((s) => s.panel === 'skipConfirm');
  if (!open) return null;
  return (
    <View
      style={[
        StyleSheet.absoluteFill,
        styles.center,
        { backgroundColor: theme.table.vignette, paddingHorizontal: space[5] * scale },
      ]}
    >
      <View style={styles.full}>
        <Panel testID="skip-confirm-panel">
          <GameText variant="body" accessibilityRole="alert">
            {SKIP_QUESTION}
          </GameText>
          <View style={{ gap: space[3] * scale }}>
            <Button
              variant="primary"
              label="Keep learning"
              testID="skip-cancel"
              onPress={onCancel}
            />
            <Button variant="secondary" label="Skip" testID="skip-confirm" onPress={onConfirm} />
          </View>
        </Panel>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  center: { alignItems: 'center', justifyContent: 'center' },
  full: { width: '100%' },
});
