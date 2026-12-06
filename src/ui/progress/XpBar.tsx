/**
 * The XP bar (spec 0015 AC-8, AC-11): a thin tube filled to your progress inside the level,
 * with "Level L" on the left and "N XP to level L + 1" on the right. Plain for now: the fill
 * and level up burst on the UI thread come with the reveal's feel (build plan task 7).
 */
import { StyleSheet, View } from 'react-native';

import { progressOf } from '@/match/progression';
import { GameText } from '@/ui/GameText';
import { color, radius, space, useScale } from '@/ui/theme';

import { levelLabel, toNextLabel } from './words';

const HEIGHT = 8;

export function XpBar({ xp, testID = 'xp-bar' }: { xp: number; testID?: string }) {
  const scale = useScale();
  const p = progressOf(xp);
  const share = p.needed > 0 ? p.into / p.needed : 0;
  return (
    <View style={{ gap: space[1] * scale }}>
      <View style={styles.row}>
        <GameText variant="label" family="display" testID={`${testID}-level`}>
          {levelLabel(p.level)}
        </GameText>
        <GameText variant="caption" tabular color={color.ui.inkDim} testID={`${testID}-to-next`}>
          {toNextLabel(xp)}
        </GameText>
      </View>
      <View
        testID={testID}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={levelLabel(p.level)}
        accessibilityValue={{ min: 0, max: p.needed, now: p.into, text: toNextLabel(xp) }}
        style={{
          height: HEIGHT * scale,
          borderRadius: radius.chip,
          backgroundColor: color.ui.cardBody,
          borderColor: color.ui.surfaceEdge,
          borderWidth: 1,
          overflow: 'hidden',
        }}
      >
        <View
          style={{
            width: `${Math.round(share * 1000) / 10}%`,
            height: '100%',
            backgroundColor: color.card.b.base,
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
});
