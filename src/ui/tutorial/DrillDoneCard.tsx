/**
 * The drill done card (spec 0013 AC-12): names what is next ("Nice! Next up: Chains.") and waits
 * for Next, so a slow reader is never rushed. After the last drill it reads "You're ready. Let's
 * play for real!" and its Next starts the real match.
 */
import { StyleSheet, View } from 'react-native';

import { useCoach } from '@/stores/coachStore';
import { Button } from '@/ui/Button';
import { GameText } from '@/ui/GameText';
import { Panel } from '@/ui/Panel';
import { space, useScale, useTheme } from '@/ui/theme';

export function DrillDoneCard({ onNext }: { onNext: () => void }) {
  const scale = useScale();
  const theme = useTheme();
  const open = useCoach((s) => s.panel === 'drillDone');
  const line = useCoach((s) => s.doneLine);
  const last = useCoach((s) => s.lastDrill);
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
        <Panel testID="drill-done">
          <GameText variant="heading" accessibilityRole="header">
            {line ?? ''}
          </GameText>
          <Button
            variant="primary"
            label="Next"
            cue={last ? 'go' : 'tap'}
            testID="drill-next"
            onPress={onNext}
          />
        </Panel>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  full: { width: '100%' },
});
