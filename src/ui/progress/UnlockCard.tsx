/**
 * One unlock card (spec 0015 AC-7, AC-8): what you unlocked, with **Equip** for a card back or
 * a table (applies at once through the theme) or **Use** for a character (sets your saved pick,
 * so it plays from the very next match). Showing the card takes its item off the NEW list.
 */
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import type { CharacterId } from '@/engine';
import type { CardBackId, TableThemeId, UnlockId } from '@/match/progression';
import { playCue } from '@/services/audio';
import { profileStore, useProfile } from '@/stores/profileStore';
import { useSetupStore } from '@/stores/setupStore';
import { Button } from '@/ui/Button';
import { CharacterEmblem } from '@/ui/CharacterEmblem';
import { GameText } from '@/ui/GameText';
import { characters, color, progressWords, radius, space, useScale } from '@/ui/theme';

import { fill, splitUnlock, unlockKindName, unlockName } from './words';

export function UnlockCard({ id, onNext }: { id: UnlockId; onNext?: () => void }) {
  const scale = useScale();
  const { kind, key } = splitUnlock(id);
  const name = unlockName(id);

  useEffect(() => {
    profileStore.getState().markSeen([id]);
    // AC-9: each unlock card lands with its cue (it follows the sound setting).
    playCue('progress.unlock');
  }, [id]);

  return (
    <View
      testID="unlock-card"
      style={{
        gap: space[3] * scale,
        padding: space[3] * scale,
        borderRadius: radius.panel * scale,
        borderColor:
          kind === 'character' ? characters[key as CharacterId].color : color.ui.surfaceEdge,
        borderWidth: 1.5 * scale,
        backgroundColor: color.ui.cardBody,
      }}
    >
      <View style={[styles.row, { gap: space[3] * scale }]}>
        {kind === 'character' && <CharacterEmblem id={key as CharacterId} size={40} />}
        <View
          style={styles.fill}
          accessible
          accessibilityLabel={`${progressWords.unlocked}, ${unlockKindName(id)}, ${name}`}
        >
          <GameText variant="caption" color={color.ui.inkDim}>
            {`${progressWords.unlocked} · ${unlockKindName(id)}`}
          </GameText>
          <GameText variant="heading" family="display">
            {name}
          </GameText>
        </View>
      </View>
      <View style={{ gap: space[2] * scale }}>
        {kind === 'character' ? (
          <UseButton id={key as CharacterId} name={name} />
        ) : (
          <EquipButton slot={kind} id={key as CardBackId | TableThemeId} />
        )}
        {onNext && (
          <Button
            variant="secondary"
            label={progressWords.next}
            testID="unlock-next"
            onPress={onNext}
          />
        )}
      </View>
    </View>
  );
}

function UseButton({ id, name }: { id: CharacterId; name: string }) {
  const pick = useSetupStore((s) => s.character);
  const setCharacter = useSetupStore((s) => s.setCharacter);
  const inUse = pick === id;
  return (
    <Button
      variant="primary"
      label={fill(inUse ? progressWords.inUse : progressWords.use, { name })}
      testID="unlock-use"
      disabled={inUse}
      onPress={() => setCharacter(id)}
    />
  );
}

function EquipButton({ slot, id }: { slot: 'cardBack' | 'table'; id: CardBackId | TableThemeId }) {
  const equipped = useProfile((s) => s.equipped[slot] === id);
  return (
    <Button
      variant="primary"
      label={equipped ? progressWords.equipped : progressWords.equip}
      testID="unlock-equip"
      disabled={equipped}
      onPress={() => profileStore.getState().equip(slot, id)}
    />
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  fill: { flex: 1 },
});
