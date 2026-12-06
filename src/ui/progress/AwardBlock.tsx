/**
 * What a match earned (spec 0015 AC-8), shown on the result panel below the stats: the XP lines,
 * the difficulty multiplier, **+N XP**, the XP bar at the new total with "Level N!" when you
 * leveled up, then the unlock cards one at a time. Plain for now: the ticks, the bar fill, the
 * burst, the cues and the announcement come with the reveal's feel (build plan task 7).
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { AwardResult } from '@/stores/profileStore';
import type { Difficulty } from '@/stores/setupStore';
import { GameText } from '@/ui/GameText';
import { color, progressWords, space, useScale } from '@/ui/theme';

import { UnlockCard } from './UnlockCard';
import { fill, lineLabel, multiplierLabel } from './words';
import { XpBar } from './XpBar';

export function AwardBlock({ award, difficulty }: { award: AwardResult; difficulty: Difficulty }) {
  const scale = useScale();
  const [shown, setShown] = useState(0);
  const multiplier = multiplierLabel(award.multiplier, difficulty);
  const card = award.unlocked[shown];
  const leveled = award.levelAfter > award.levelBefore;

  return (
    <View testID="award-block" style={{ gap: space[2] * scale }}>
      <View style={[styles.lines, { columnGap: space[3] * scale }]}>
        {award.lines.map((line) => (
          <XpRow
            key={line.key}
            label={lineLabel(line)}
            value={`+${line.xp}`}
            testID={`xp-line-${line.key}`}
          />
        ))}
        {multiplier !== null && <XpRow label={multiplier} value="" testID="xp-line-multiplier" />}
      </View>
      <GameText
        variant="heading"
        family="display"
        align="center"
        color={color.card.b.base}
        testID="xp-total"
      >
        {fill(progressWords.total, { n: award.total })}
      </GameText>
      {leveled && (
        <GameText
          variant="heading"
          family="display"
          align="center"
          color={color.ui.success}
          testID="xp-level-up"
        >
          {fill(progressWords.levelUp, { l: award.levelAfter })}
        </GameText>
      )}
      <XpBar xp={award.xpAfter} testID="result-xp-bar" />
      {card !== undefined && (
        // Next on the last card closes the cards; Rematch and Home stay live throughout.
        <UnlockCard key={card} id={card} onNext={() => setShown((n) => n + 1)} />
      )}
    </View>
  );
}

function XpRow({ label, value, testID }: { label: string; value: string; testID: string }) {
  return (
    <View
      accessible
      accessibilityLabel={value ? `${label}, ${value} XP` : label}
      testID={testID}
      style={styles.row}
    >
      <GameText variant="caption" color={color.ui.inkDim}>
        {label}
      </GameText>
      {value !== '' && (
        <GameText variant="caption" tabular>
          {` ${value}`}
        </GameText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  lines: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  row: { flexDirection: 'row' },
});
