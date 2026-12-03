/**
 * `PlayerChip` (AC-7): name, card count and whose turn it is. A bot's chip also shows its
 * style tag ("Aggro", "Careful", "Chaos") under the name (spec 0005, AC-3). The active player gets a thicker
 * outline, a glow and a turn marker, so the turn never reads by color alone. The name scales
 * (one line, tail ellipsis); the count stays fixed size in Inter tabular figures.
 *
 * On the match table (spec 0004) it also shows two moments: `alert` pulses a warn ring while a
 * penalty stack is aimed at this seat (AC-8), and `winner` glows it with a trophy when the match
 * ends (AC-13). Both carry a second cue beyond color (the pulse, the trophy).
 */
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { GameText } from '@/ui/GameText';
import { Icon } from '@/ui/Icon';
import { color, radius, space, useMotion, useScale } from '@/ui/theme';

const ACTIVE = color.card.b.base;
const ALERT = color.ui.warn;
const WINNER = color.ui.success;

export function chipLabel(
  name: string,
  cardCount: number,
  active: boolean,
  extra: { winner?: boolean; tag?: string } = {},
): string {
  const cards = `${cardCount} ${cardCount === 1 ? 'card' : 'cards'}`;
  const parts = extra.tag ? [name, extra.tag, cards] : [name, cards];
  if (active) parts.push('their turn');
  if (extra.winner) parts.push('winner');
  return parts.join(', ');
}

/** The warn ring that pulses around a chip a penalty stack is aimed at. */
function AlertRing() {
  const scale = useScale();
  const motion = useMotion();
  const level = useSharedValue(1);

  useEffect(() => {
    if (motion.reduced) {
      level.set(1);
      return;
    }
    const slow = motion.timing('slow');
    level.set(0.35);
    level.set(withRepeat(withSequence(withTiming(1, slow), withTiming(0.35, slow)), -1));
    return () => cancelAnimation(level);
  }, [motion, level]);

  const style = useAnimatedStyle(() => ({ opacity: level.get() }));
  const pad = 4 * scale;
  return (
    <Animated.View
      pointerEvents="none"
      testID="chip-alert-ring"
      style={[
        styles.ring,
        {
          top: -pad,
          bottom: -pad,
          left: -pad,
          right: -pad,
          borderRadius: radius.chip,
          borderWidth: 2 * scale,
          borderColor: ALERT,
          boxShadow: `0px 0px ${12 * scale}px ${ALERT}`,
        },
        style,
      ]}
    />
  );
}

export function PlayerChip({
  name,
  cardCount,
  active,
  alert = false,
  winner = false,
  tag,
  testID,
}: {
  name: string;
  /** A bot's style tag, shown under the name. */
  tag?: string;
  cardCount: number;
  active: boolean;
  /** A penalty stack is aimed at this seat. */
  alert?: boolean;
  /** This seat won (or shares first place). */
  winner?: boolean;
  testID: string;
}) {
  const scale = useScale();
  const edge = winner ? WINNER : active ? ACTIVE : color.ui.surfaceEdge;
  const lit = winner || active;
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="text"
      accessibilityLabel={chipLabel(name, cardCount, active, { winner, tag })}
      accessibilityState={{ selected: active }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        maxWidth: '100%',
        gap: space[2] * scale,
        minHeight: 36 * scale,
        paddingHorizontal: space[3] * scale,
        paddingVertical: tag ? space[0] * scale : 0,
        borderRadius: radius.chip,
        backgroundColor: color.ui.surface,
        borderWidth: (lit ? 2 : 1) * scale,
        borderColor: edge,
        boxShadow: lit ? `0px 0px ${(winner ? 18 : 10) * scale}px ${edge}` : undefined,
      }}
    >
      {alert && <AlertRing />}
      {winner && <Icon name="Trophy" size={16} weight="fill" color={WINNER} />}
      {active && !winner && (
        <Svg width={8 * scale} height={10 * scale} viewBox="0 0 8 10">
          <Path d="M0 0 L8 5 L0 10 Z" fill={ACTIVE} />
        </Svg>
      )}
      <View style={{ flexShrink: 1 }}>
        <GameText variant="label" numberOfLines={1} ellipsizeMode="tail">
          {name}
        </GameText>
        {tag ? (
          <GameText
            variant="caption"
            color={color.ui.inkDim}
            numberOfLines={1}
            ellipsizeMode="tail"
            testID={`${testID}-tag`}
          >
            {tag}
          </GameText>
        ) : null}
      </View>
      <View
        style={{
          minWidth: 24 * scale,
          paddingHorizontal: space[1] * scale,
          borderRadius: radius.chip,
          backgroundColor: color.ui.cardBody,
          alignItems: 'center',
        }}
      >
        <GameText variant="label" family="ui" fixed tabular color={lit ? edge : color.ui.ink}>
          {cardCount}
        </GameText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { position: 'absolute' },
});
