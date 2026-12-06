/**
 * The drill list (spec 0013 AC-15): How to play opens it, and so does `/tutorial` once the
 * tutorial is done. One row per drill (its name and about 30 s) replays that drill alone, and
 * Done goes back. The route owns navigation; this only reports the pick.
 */
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { DrillId } from '@/match/tutorial/constants';
import { useEffects } from '@/render/effects/effects';
import { TableBackground } from '@/render/effects/TableBackground';
import { Button } from '@/ui/Button';
import { GameText } from '@/ui/GameText';
import { color, space, useScale, useTheme } from '@/ui/theme';

export interface DrillRow {
  id: DrillId;
  name: string;
}

export const DRILL_LIST_TITLE = 'How to play';
export const DRILL_LIST_HINT = 'Pick a drill to replay it. Each takes about 30 s.';

export function DrillList({
  drills,
  onPick,
  onDone,
}: {
  drills: readonly DrillRow[];
  onPick: (id: DrillId) => void;
  onDone: () => void;
}) {
  const theme = useTheme();
  const fx = useEffects();
  const scale = useScale();
  return (
    <View style={[styles.fill, { backgroundColor: theme.table.bg }]} testID="drill-list">
      <TableBackground theme={theme} gridShimmer={fx.gridShimmer} />
      <SafeAreaView
        style={[styles.fill, { paddingHorizontal: space[5] * scale, gap: space[5] * scale }]}
      >
        <View style={{ gap: space[2] * scale, paddingTop: space[5] * scale }}>
          <GameText variant="title" accessibilityRole="header">
            {DRILL_LIST_TITLE}
          </GameText>
          <GameText variant="body" color={color.ui.inkDim}>
            {DRILL_LIST_HINT}
          </GameText>
        </View>
        <View style={[styles.fill, { gap: space[3] * scale }]}>
          {drills.map((d) => (
            <Button
              key={d.id}
              variant="secondary"
              label={`${d.name} · 30 s`}
              accessibilityLabel={`${d.name}, about 30 seconds`}
              testID={`drill-row-${d.id}`}
              onPress={() => onPick(d.id)}
            />
          ))}
        </View>
        <View style={{ paddingBottom: space[5] * scale }}>
          <Button variant="primary" label="Done" testID="drill-list-done" onPress={onDone} />
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
