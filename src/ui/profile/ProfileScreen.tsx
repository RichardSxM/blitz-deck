/**
 * The profile screen (spec 0015 AC-11), opened from the Home level badge. Top to bottom: your
 * level (a big ring badge, the XP bar and "N XP to level L + 1"), the unlock track, the locker
 * (AC-12) and your lifetime stats. It keeps the Neon Grid brand background (AC-14). Back uses the
 * shared `goHome` rule, and closing it takes the backs and tables it showed off the NEW list.
 */
import { useEffect } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';

import { progressOf, type UnlockId } from '@/match/progression';
import { useEffects } from '@/render/effects/effects';
import { TableBackground } from '@/render/effects/TableBackground';
import { profileStore, useProfile } from '@/stores/profileStore';
import { Button } from '@/ui/Button';
import { GameText } from '@/ui/GameText';
import { Icon } from '@/ui/Icon';
import { Panel } from '@/ui/Panel';
import { XpBar } from '@/ui/progress/XpBar';
import { levelLabel } from '@/ui/progress/words';
import { color, progressWords, space, useScale, useTheme } from '@/ui/theme';

import { Locker } from './Locker';
import { ProfileStats } from './ProfileStats';
import { UnlockTrack } from './UnlockTrack';

const P = progressWords.profile;
/** The big level badge, in design units. */
const RING = 96;
const RING_STROKE = 4;

/** The backs and tables on the NEW list: the locker shows them, so closing marks them seen. */
function freshLooks(fresh: readonly UnlockId[]): UnlockId[] {
  return fresh.filter((id) => id.startsWith('cardBack:') || id.startsWith('table:'));
}

function LevelRing({ xp }: { xp: number }) {
  const scale = useScale();
  const p = progressOf(xp);
  const side = RING * scale;
  const r = (side - RING_STROKE * scale) / 2;
  const around = 2 * Math.PI * r;
  const share = p.needed > 0 ? p.into / p.needed : 0;
  return (
    <View
      style={[styles.ring, { width: side, height: side }]}
      accessible
      accessibilityLabel={levelLabel(p.level)}
    >
      <Svg width={side} height={side} style={StyleSheet.absoluteFill}>
        <Circle
          cx={side / 2}
          cy={side / 2}
          r={r}
          stroke={color.ui.surfaceEdge}
          strokeOpacity={0.45}
          strokeWidth={RING_STROKE * scale}
          fill={color.ui.cardBody}
        />
        <Circle
          cx={side / 2}
          cy={side / 2}
          r={r}
          stroke={color.card.b.base}
          strokeWidth={RING_STROKE * scale}
          strokeLinecap="round"
          strokeDasharray={`${around * share} ${around}`}
          fill="none"
          transform={`rotate(-90 ${side / 2} ${side / 2})`}
        />
      </Svg>
      <GameText
        variant="title"
        family="display"
        tabular
        color={color.card.b.base}
        glow={{ color: color.card.b.base, radius: 12 }}
        testID="profile-level"
      >
        {String(p.level)}
      </GameText>
    </View>
  );
}

export function ProfileScreen({ onClose }: { onClose: () => void }) {
  const scale = useScale();
  const theme = useTheme();
  const fx = useEffects();
  const xp = useProfile((s) => s.xp);
  const level = progressOf(xp).level;
  const pad = space[5] * scale;

  // AC-12: closing the profile takes the backs and tables it showed off the NEW list.
  useEffect(() => {
    const shown = freshLooks(profileStore.getState().fresh);
    return () => profileStore.getState().markSeen(shown);
  }, []);

  return (
    <View style={styles.fill} testID="profile-screen">
      <TableBackground theme={theme} gridShimmer={fx.gridShimmer} />
      <SafeAreaView style={styles.fill} edges={['top', 'left', 'right']}>
        <View style={[styles.row, { paddingHorizontal: pad, gap: space[2] * scale }]}>
          <Button
            variant="icon"
            icon={<Icon name="ArrowLeft" />}
            accessibilityLabel={P.back}
            testID="profile-back"
            onPress={onClose}
          />
          <GameText variant="title" accessibilityRole="header">
            {P.title}
          </GameText>
        </View>
        <ScrollView
          testID="profile-scroll"
          contentContainerStyle={{ padding: pad, gap: pad, paddingBottom: space[7] * 2 * scale }}
        >
          <Panel title={P.sections.level} testID="profile-level-section">
            <View style={styles.center}>
              <LevelRing xp={xp} />
            </View>
            <XpBar xp={xp} testID="profile-xp-bar" />
          </Panel>
          <Panel title={P.sections.track} testID="profile-track-section">
            <UnlockTrack level={level} />
          </Panel>
          <Panel title={P.sections.locker} testID="profile-locker-section">
            <Locker />
          </Panel>
          <Panel title={P.sections.stats} testID="profile-stats-section">
            <ProfileStats />
          </Panel>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  center: { alignItems: 'center' },
  ring: { alignItems: 'center', justifyContent: 'center' },
});
