/**
 * `CharacterEmblem` (spec 0008, API surface): a character's icon in a ring of its color, with a
 * baked glow (a static shadow, no per frame work). Random gets its own white Shuffle emblem.
 * Decorative: the control around it carries the name.
 */
import { View } from 'react-native';

import type { CharacterId } from '@/engine';
import { Icon } from '@/ui/Icon';
import { characters, color, useScale } from '@/ui/theme';

export function CharacterEmblem({
  id,
  size = 32,
  dim = false,
  testID,
}: {
  id: CharacterId | 'random';
  /** Outer diameter in design units. */
  size?: number;
  dim?: boolean;
  testID?: string;
}) {
  const scale = useScale();
  const look = characters[id];
  const d = size * scale;
  return (
    <View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: d,
        height: d,
        borderRadius: d / 2,
        borderWidth: 2 * scale,
        borderColor: look.color,
        backgroundColor: color.ui.surface,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: dim ? 0.4 : 1,
        boxShadow: dim ? undefined : `0px 0px ${8 * scale}px ${look.color}`,
      }}
    >
      <Icon name={look.icon} size={size * 0.56} weight="fill" color={look.color} />
    </View>
  );
}
