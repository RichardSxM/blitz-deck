/**
 * The character picker (spec 0008 AC-10): five rows, Random then the roster in order, as a
 * radio group with `checked` on your pick. A tap sets the pick and closes the sheet. Every row
 * is at least 44 tall and grows with large text.
 */
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { CHARACTER_IDS } from '@/engine';
import type { CharacterPick } from '@/match/params';
import { useSetupStore } from '@/stores/setupStore';
import { CharacterEmblem } from '@/ui/CharacterEmblem';
import { GameText } from '@/ui/GameText';
import { characters, color, radius, size, space, useScale } from '@/ui/theme';

export const PICKS: readonly CharacterPick[] = ['random', ...CHARACTER_IDS];

export function pickLabel(pick: CharacterPick): string {
  const look = characters[pick];
  return pick === 'random'
    ? `${look.name}, ${look.powerText}`
    : `${look.name}, ${look.powerName}, ${look.powerText}`;
}

export function CharacterPicker({ onDone }: { onDone: () => void }) {
  const scale = useScale();
  const pick = useSetupStore((s) => s.character);
  const setCharacter = useSetupStore((s) => s.setCharacter);

  return (
    <ScrollView
      testID="character-picker"
      style={[styles.fill, { backgroundColor: color.ui.surface }]}
      contentContainerStyle={{ padding: space[5] * scale, gap: space[2] * scale }}
    >
      <GameText
        variant="label"
        color={color.ui.ink}
        accessibilityRole="header"
        style={styles.title}
      >
        Character
      </GameText>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="Character"
        style={{ gap: space[2] * scale }}
      >
        {PICKS.map((id) => {
          const look = characters[id];
          const checked = id === pick;
          return (
            <Pressable
              key={id}
              testID={`character-${id}`}
              accessibilityRole="radio"
              accessibilityLabel={pickLabel(id)}
              accessibilityState={{ checked }}
              onPress={() => {
                setCharacter(id);
                onDone();
              }}
              style={({ pressed }) => [
                styles.row,
                {
                  minHeight: Math.max(size.hit.min, size.hit.min * scale),
                  gap: space[3] * scale,
                  paddingHorizontal: space[3] * scale,
                  paddingVertical: space[2] * scale,
                  borderRadius: radius.chip,
                  borderWidth: (checked ? 2 : 1) * scale,
                  borderColor: checked ? look.color : color.ui.surfaceEdge,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <CharacterEmblem id={id} size={36} />
              <View style={styles.fill}>
                <GameText variant="label" color={checked ? look.color : color.ui.ink}>
                  {id === 'random' ? look.name : `${look.name} · ${look.powerName}`}
                </GameText>
                <GameText variant="caption" color={color.ui.inkDim}>
                  {look.powerText}
                </GameText>
              </View>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  title: { textTransform: 'uppercase', letterSpacing: 2 },
});
