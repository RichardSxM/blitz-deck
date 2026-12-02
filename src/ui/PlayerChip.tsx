/**
 * `PlayerChip` (AC-7): name, card count and whose turn it is. The active player gets a thicker
 * outline, a glow and a turn marker, so the turn never reads by color alone. The name scales
 * (one line, tail ellipsis); the count stays fixed size in Inter tabular figures.
 */
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { GameText } from '@/ui/GameText';
import { color, radius, space, useScale } from '@/ui/theme';

const ACTIVE = color.card.b.base;

export function chipLabel(name: string, cardCount: number, active: boolean): string {
  const cards = `${cardCount} ${cardCount === 1 ? 'card' : 'cards'}`;
  return active ? `${name}, ${cards}, their turn` : `${name}, ${cards}`;
}

export function PlayerChip({
  name,
  cardCount,
  active,
  testID,
}: {
  name: string;
  cardCount: number;
  active: boolean;
  testID: string;
}) {
  const scale = useScale();
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="text"
      accessibilityLabel={chipLabel(name, cardCount, active)}
      accessibilityState={{ selected: active }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        maxWidth: '100%',
        gap: space[2] * scale,
        minHeight: 36 * scale,
        paddingHorizontal: space[3] * scale,
        borderRadius: radius.chip,
        backgroundColor: color.ui.surface,
        borderWidth: (active ? 2 : 1) * scale,
        borderColor: active ? ACTIVE : color.ui.surfaceEdge,
        boxShadow: active ? `0px 0px ${10 * scale}px ${ACTIVE}` : undefined,
      }}
    >
      {active && (
        <Svg width={8 * scale} height={10 * scale} viewBox="0 0 8 10">
          <Path d="M0 0 L8 5 L0 10 Z" fill={ACTIVE} />
        </Svg>
      )}
      <GameText variant="label" numberOfLines={1} ellipsizeMode="tail" style={{ flexShrink: 1 }}>
        {name}
      </GameText>
      <View
        style={{
          minWidth: 24 * scale,
          paddingHorizontal: space[1] * scale,
          borderRadius: radius.chip,
          backgroundColor: color.ui.cardBody,
          alignItems: 'center',
        }}
      >
        <GameText variant="label" family="ui" fixed tabular color={active ? ACTIVE : color.ui.ink}>
          {cardCount}
        </GameText>
      </View>
    </View>
  );
}
