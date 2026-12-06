/**
 * The unlock track (spec 0015 AC-11): levels 1 to 9, each marked Got, Next or Later with its
 * item names. The mark is a word, so it never reads by color alone. Past the last level it says
 * everything is unlocked and your level keeps counting.
 */
import { StyleSheet, View } from 'react-native';

import { GameText } from '@/ui/GameText';
import { levelLabel } from '@/ui/progress/words';
import { color, progressWords, radius, space, useScale } from '@/ui/theme';

import { trackDone, trackRows, type TrackMark } from './profileModel';

const P = progressWords.profile;

const MARK_COLOR = {
  got: color.ui.success,
  next: color.card.b.base,
  later: color.ui.inkDim,
} as const satisfies Record<TrackMark, string>;

export function UnlockTrack({ level }: { level: number }) {
  const scale = useScale();
  return (
    <View style={{ gap: space[2] * scale }} testID="profile-track">
      {trackRows(level).map((row) => {
        const next = row.mark === 'next';
        return (
          <View
            key={row.level}
            testID={`track-level-${row.level}`}
            accessible
            accessibilityLabel={row.label}
            style={[
              styles.row,
              {
                gap: space[3] * scale,
                paddingVertical: space[2] * scale,
                paddingHorizontal: space[3] * scale,
                borderRadius: radius.button * scale,
                borderWidth: (next ? 2 : 1) * scale,
                borderColor: next ? color.card.b.base : color.ui.surfaceEdge,
                opacity: row.mark === 'later' ? 0.7 : 1,
              },
            ]}
          >
            <GameText variant="label" family="display" tabular style={{ width: 64 * scale }}>
              {levelLabel(row.level)}
            </GameText>
            <GameText variant="body" style={styles.fill}>
              {row.names.join(', ')}
            </GameText>
            <GameText
              variant="caption"
              weight={600}
              color={MARK_COLOR[row.mark]}
              testID={`track-level-${row.level}-mark`}
            >
              {P.track[row.mark]}
            </GameText>
          </View>
        );
      })}
      {trackDone(level) && (
        <GameText
          variant="caption"
          align="center"
          color={color.ui.inkDim}
          testID="profile-track-maxed"
        >
          {progressWords.maxed}
        </GameText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  fill: { flex: 1 },
});
