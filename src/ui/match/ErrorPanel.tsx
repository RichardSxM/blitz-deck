/**
 * The error panel (spec 0004, AC-14, `error-panel`), in two places:
 *  - `ErrorPanel`: the match froze on a glitch the runner already reported to Sentry (with the
 *    seed, setup, engine version and moves). Offers a new match or home.
 *  - `MatchCrashScreen`: the `/match` route's error boundary, after a render crash. It reports
 *    the crash itself, because the boundary catches it before Sentry's root wrapper would.
 */
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { reportError } from '@/services/sentry';
import { useMatchStore } from '@/stores/matchStore';
import { Button } from '@/ui/Button';
import { GameText } from '@/ui/GameText';
import { Panel } from '@/ui/Panel';
import { color, space, useScale, useTheme } from '@/ui/theme';

export function GlitchPanel({
  onNewMatch,
  onHome,
}: {
  onNewMatch: () => void;
  onHome: () => void;
}) {
  const scale = useScale();
  return (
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
  );
}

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
        <GlitchPanel onNewMatch={onNewMatch} onHome={onHome} />
      </View>
    </View>
  );
}

export function MatchCrashScreen({
  error,
  onNewMatch,
  onHome,
}: {
  error: Error;
  onNewMatch: () => void;
  onHome: () => void;
}) {
  const scale = useScale();
  const theme = useTheme();

  useEffect(() => {
    reportError(error, { area: 'match', where: 'render' });
  }, [error]);

  return (
    <View
      testID="match-crash"
      style={[
        styles.screen,
        styles.center,
        { backgroundColor: theme.table.bg, paddingHorizontal: space[5] * scale },
      ]}
    >
      <View style={styles.full}>
        <GlitchPanel onNewMatch={onNewMatch} onHome={onHome} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  full: { width: '100%' },
});
