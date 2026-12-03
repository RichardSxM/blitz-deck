/**
 * `Badge` (AC-7): a small filled pill. The label is `color.ui.cardBody` on the tone fill
 * (contrast checked at 4.5:1 or more). One line, scales, `maxWidth` 160, tail ellipsis.
 */
import { View } from 'react-native';

import { GameText } from '@/ui/GameText';
import { color, radius, space, useScale, useTheme } from '@/ui/theme';

export type BadgeTone = 'brand' | 'success' | 'warn' | 'danger';

export function useBadgeFill(tone: BadgeTone): string {
  const theme = useTheme();
  return tone === 'brand' ? theme.cardBack.frame : color.ui[tone];
}

export function Badge({
  label,
  tone,
  testID,
}: {
  label: string;
  tone: BadgeTone;
  testID?: string;
}) {
  const scale = useScale();
  const fill = useBadgeFill(tone);
  return (
    <View
      testID={testID}
      style={{
        alignSelf: 'flex-start',
        maxWidth: 160 * scale,
        backgroundColor: fill,
        borderRadius: radius.chip,
        paddingHorizontal: space[2] * scale,
        paddingVertical: space[0] * scale,
      }}
    >
      <GameText variant="caption" weight={600} color={color.ui.cardBody} numberOfLines={1}>
        {label}
      </GameText>
    </View>
  );
}
