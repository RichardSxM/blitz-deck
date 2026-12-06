/**
 * The profile screen (spec 0015 AC-11), opened from the Home level badge. Today it holds the
 * Level section: a big badge, the XP bar and "N XP to level L + 1". The unlock track, the
 * locker and the stats join it in build plan task 5. Back uses the shared `goHome` rule.
 */
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useEffects } from '@/render/effects/effects';
import { TableBackground } from '@/render/effects/TableBackground';
import { progressOf } from '@/match/progression';
import { useProfile } from '@/stores/profileStore';
import { Button } from '@/ui/Button';
import { GameText } from '@/ui/GameText';
import { Icon } from '@/ui/Icon';
import { Panel } from '@/ui/Panel';
import { XpBar } from '@/ui/progress/XpBar';
import { levelLabel } from '@/ui/progress/words';
import { color, space, useScale, useTheme } from '@/ui/theme';

export function ProfileScreen({ onClose }: { onClose: () => void }) {
  const scale = useScale();
  const theme = useTheme();
  const fx = useEffects();
  const xp = useProfile((s) => s.xp);
  const level = progressOf(xp).level;
  const pad = space[5] * scale;

  return (
    <View style={styles.fill} testID="profile-screen">
      <TableBackground theme={theme} gridShimmer={fx.gridShimmer} />
      <SafeAreaView style={styles.fill} edges={['top', 'left', 'right']}>
        <View style={[styles.row, { paddingHorizontal: pad, gap: space[2] * scale }]}>
          <Button
            variant="icon"
            icon={<Icon name="ArrowLeft" />}
            accessibilityLabel="Back"
            testID="profile-back"
            onPress={onClose}
          />
          <GameText variant="title" accessibilityRole="header">
            Profile
          </GameText>
        </View>
        <ScrollView
          testID="profile-scroll"
          contentContainerStyle={{ padding: pad, gap: pad, paddingBottom: space[7] * 2 * scale }}
        >
          <Panel testID="profile-level-section">
            <GameText
              variant="hero"
              family="display"
              align="center"
              color={color.card.b.base}
              glow={{ color: color.card.b.base, radius: 12 }}
              testID="profile-level"
            >
              {String(level)}
            </GameText>
            <XpBar xp={xp} testID="profile-xp-bar" />
            <GameText variant="caption" align="center" color={color.ui.inkDim}>
              {levelLabel(level)}
            </GameText>
          </Panel>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
});
