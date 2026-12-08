/**
 * The character picker (spec 0008 AC-10): five rows, Random then the roster in order, as a
 * radio group with `checked` on your pick. A tap sets the pick and closes the sheet. Every row
 * is at least 44 tall and grows with large text.
 * Spec 0015 AC-13: a locked character is dimmed, shows a lock and "Level N", and can't be
 * picked; a saved pick you do not own checks Random. Owned characters you have not seen yet
 * show NEW, and closing the picker takes them off the NEW list.
 */
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { CHARACTER_IDS, type CharacterId } from '@/engine';
import type { CharacterPick } from '@/match/params';
import { characterUnlock, playablePick, unlockLevel, type UnlockId } from '@/match/progression';
import { track } from '@/services/analytics';
import { profileStore, useProfile } from '@/stores/profileStore';
import { useSetupStore } from '@/stores/setupStore';
import { Badge } from '@/ui/Badge';
import { CharacterEmblem } from '@/ui/CharacterEmblem';
import { GameText } from '@/ui/GameText';
import { Icon } from '@/ui/Icon';
import { fill } from '@/ui/progress/words';
import { characters, color, progressWords, radius, size, space, useScale } from '@/ui/theme';

export const PICKS: readonly CharacterPick[] = ['random', ...CHARACTER_IDS];

export function pickLabel(pick: CharacterPick): string {
  const look = characters[pick];
  return pick === 'random'
    ? `${look.name}, ${look.powerText}`
    : `${look.name}, ${look.powerName}, ${look.powerText}`;
}

/** Spec 0015 AC-13: the level that unlocks a character, or null when you own it (or Random). */
export function lockedAt(id: CharacterPick, owned: readonly UnlockId[]): number | null {
  if (id === 'random') return null;
  const unlock = characterUnlock(id);
  return owned.includes(unlock) ? null : unlockLevel(unlock);
}

function freshCharacters(fresh: readonly UnlockId[]): UnlockId[] {
  return fresh.filter((id) => id.startsWith('character:'));
}

export function CharacterPicker({ onDone }: { onDone: () => void }) {
  const scale = useScale();
  const saved = useSetupStore((s) => s.character);
  const setCharacter = useSetupStore((s) => s.setCharacter);
  const owned = useProfile((s) => s.owned);
  const fresh = useProfile((s) => s.fresh);
  const pick = playablePick(saved, owned);

  // Closing the picker takes the NEW characters it showed off the list (AC-13).
  useEffect(() => {
    const shown = freshCharacters(profileStore.getState().fresh);
    return () => profileStore.getState().markSeen(shown);
  }, []);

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
          const locked = lockedAt(id, owned);
          const isNew = id !== 'random' && fresh.includes(characterUnlock(id as CharacterId));
          const lockedText = locked === null ? null : fill(progressWords.locked, { l: locked });
          const label = [pickLabel(id), lockedText, isNew ? progressWords.fresh : null]
            .filter((part) => part !== null)
            .join(', ');
          return (
            <Pressable
              key={id}
              testID={`character-${id}`}
              accessibilityRole="radio"
              accessibilityLabel={label}
              accessibilityState={{ checked, disabled: locked !== null }}
              disabled={locked !== null}
              onPress={() => {
                setCharacter(id);
                // Spec 0017 AC-11: the confirmed pick.
                track({ name: 'character_picked', props: { character: id } });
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
                  opacity: locked !== null ? 0.45 : pressed ? 0.7 : 1,
                },
              ]}
            >
              <CharacterEmblem id={id} size={36} dim={locked !== null} />
              <View style={styles.fill}>
                <GameText variant="label" color={checked ? look.color : color.ui.ink}>
                  {id === 'random' ? look.name : `${look.name} · ${look.powerName}`}
                </GameText>
                <GameText variant="caption" color={color.ui.inkDim}>
                  {look.powerText}
                </GameText>
              </View>
              {isNew && (
                <Badge label={progressWords.fresh} tone="warn" testID={`character-${id}-new`} />
              )}
              {lockedText !== null && (
                <View
                  style={[styles.row, { gap: space[1] * scale }]}
                  testID={`character-${id}-locked`}
                >
                  <Icon name="Lock" size={16} color={color.ui.inkDim} />
                  <GameText variant="caption" color={color.ui.inkDim}>
                    {lockedText}
                  </GameText>
                </View>
              )}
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
