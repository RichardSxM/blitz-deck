/**
 * The Home character tile (spec 0008 AC-9): a compact square at the Mode row's right showing
 * your pick's emblem. In Blitz a tap opens the picker sheet; in Classic it dims, is disabled
 * and reads "Characters are Blitz only". Its size never changes, so the row never shifts.
 */
import { Pressable } from 'react-native';

import type { CharacterPick } from '@/match/params';
import { CharacterEmblem } from '@/ui/CharacterEmblem';
import { characters, color, powerWords, radius, size, useScale } from '@/ui/theme';

export function characterTileLabel(pick: CharacterPick, blitz: boolean): string {
  return blitz ? `Character, ${characters[pick].name}` : powerWords.blitzOnly;
}

export function CharacterTile({
  pick,
  blitz,
  onPress,
}: {
  pick: CharacterPick;
  blitz: boolean;
  onPress: () => void;
}) {
  const scale = useScale();
  const side = Math.max(size.hit.min, size.hit.min * scale);
  return (
    <Pressable
      testID="character-tile"
      accessibilityRole="button"
      accessibilityLabel={characterTileLabel(pick, blitz)}
      accessibilityState={{ disabled: !blitz }}
      disabled={!blitz}
      onPress={onPress}
      style={({ pressed }) => ({
        width: side,
        minHeight: side,
        alignSelf: 'stretch',
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: radius.chip,
        borderWidth: 1.5 * scale,
        borderColor: blitz ? characters[pick].color : color.ui.surfaceEdge,
        backgroundColor: color.ui.surface,
        opacity: blitz ? (pressed ? 0.7 : 1) : 0.45,
      })}
    >
      <CharacterEmblem id={pick} size={30} dim={!blitz} />
    </Pressable>
  );
}

/** The one line under the Mode row: your pick and its power, or why the tile is off. */
export function characterHint(pick: CharacterPick, blitz: boolean): string {
  if (!blitz) return powerWords.blitzOnly;
  const look = characters[pick];
  return pick === 'random' ? `${look.name}: ${look.powerText}` : `${look.name}: ${look.powerName}`;
}
