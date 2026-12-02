/** `Panel` (AC-7): a dark indigo surface with a thin neon edge. No blur. */
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { GameText } from '@/ui/GameText';
import { color, radius, space, useScale } from '@/ui/theme';

export function Panel({
  title,
  children,
  testID,
}: {
  title?: string;
  children: ReactNode;
  testID?: string;
}) {
  const scale = useScale();
  return (
    <View
      testID={testID}
      style={{
        backgroundColor: color.ui.surface,
        borderColor: color.ui.surfaceEdge,
        borderWidth: 1,
        borderRadius: radius.panel * scale,
        padding: space[4] * scale,
        gap: space[3] * scale,
      }}
    >
      {title !== undefined && (
        <GameText variant="heading" accessibilityRole="header">
          {title}
        </GameText>
      )}
      {children}
    </View>
  );
}
