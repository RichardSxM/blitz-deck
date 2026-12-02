/**
 * The error panel (spec 0004, AC-14, `error-panel`): the match froze on a glitch the runner
 * already reported to Sentry. Offers a new match or home. The route error boundary arrives with
 * build task 5.
 */
import { StyleSheet, View } from 'react-native';

import { useMatchStore } from '@/stores/matchStore';
import { Button } from '@/ui/Button';
import { GameText } from '@/ui/GameText';
import { Panel } from '@/ui/Panel';
import { color, space, useScale, useTheme } from '@/ui/theme';

export function ErrorPanel({ onNewMatch, onHome }: { onNewMatch: () => void; onHome: () => void }) {
  const open = useMatchStore((s) => s.overlay === 'error');
  const scale = useScale();
  const theme = useTheme();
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
        <Panel title="Something glitched" testID="error-panel">
          <GameText variant="body" color={color.ui.inkDim}>
            This match hit a snag and stopped. It has been reported so it can be fixed.
          </GameText>
          <View style={{ gap: space[3] * scale }}>
            <Button
              variant="primary"
              label="New match"
              testID="new-match-button"
              onPress={onNewMatch}
            />
            <Button variant="secondary" label="Home" testID="error-home-button" onPress={onHome} />
          </View>
        </Panel>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  full: { width: '100%' },
});
