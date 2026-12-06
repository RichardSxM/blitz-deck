/**
 * Lifetime stats (spec 0015 AC-11): matches, wins, win rate ("None yet" at 0 matches), best
 * chain, slams, powers fired, and wins per character for all four characters, locked ones too.
 */
import { StyleSheet, View } from 'react-native';

import { CHARACTER_IDS } from '@/engine';
import { useProfile } from '@/stores/profileStore';
import { GameText } from '@/ui/GameText';
import { characters, color, progressWords, space, useScale } from '@/ui/theme';

import { winRateLabel } from './profileModel';

const S = progressWords.profile.stats;

function StatRow({ label, value, testID }: { label: string; value: string; testID: string }) {
  const scale = useScale();
  return (
    <View
      style={[styles.row, { paddingVertical: space[1] * scale }]}
      testID={testID}
      accessible
      accessibilityLabel={`${label}, ${value}`}
    >
      <GameText variant="body" color={color.ui.inkDim}>
        {label}
      </GameText>
      <GameText variant="label" family="display" tabular testID={`${testID}-value`}>
        {value}
      </GameText>
    </View>
  );
}

export function ProfileStats() {
  const scale = useScale();
  const stats = useProfile((s) => s.stats);
  return (
    <View style={{ gap: space[1] * scale }} testID="profile-stats">
      <StatRow label={S.matches} value={String(stats.matches)} testID="stat-matches" />
      <StatRow label={S.wins} value={String(stats.wins)} testID="stat-wins" />
      <StatRow label={S.winRate} value={winRateLabel(stats)} testID="stat-win-rate" />
      <StatRow label={S.bestChain} value={String(stats.bestChain)} testID="stat-best-chain" />
      <StatRow label={S.slams} value={String(stats.slams)} testID="stat-slams" />
      <StatRow label={S.powersFired} value={String(stats.powersFired)} testID="stat-powers" />
      <GameText
        variant="label"
        accessibilityRole="header"
        style={[styles.subhead, { marginTop: space[3] * scale }]}
      >
        {S.byCharacter}
      </GameText>
      {CHARACTER_IDS.map((id) => (
        <StatRow
          key={id}
          label={characters[id].name}
          value={String(stats.winsByCharacter[id])}
          testID={`stat-wins-${id}`}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  subhead: { textTransform: 'uppercase', letterSpacing: 2 },
});
