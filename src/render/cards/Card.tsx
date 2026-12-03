/**
 * `Card` (spec 0003, Component surface). An `Animated.View` the match screen (#5) positions
 * through `style`. Lift and scale for the state are applied inside, layered on the caller's
 * style. Imports no Skia, so card tests need no Skia mocks.
 *
 * States differ in shape or position, not color alone (AC-4):
 *   rest      outline 1.5, glow 0.55
 *   playable  outline 2.5, glow 0.85 with a slow pulse (off under Reduce Motion)
 *   selected  lifted 14 and scaled 1.06, outline 2.5, glow 1.0
 *   disabled  outline 1, body opacity 0.45, glow 0.2
 */
import { useEffect } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  type AnimatedStyle,
} from 'react-native-reanimated';

import { cardOf, type CardId, type Color } from '@/engine';
import {
  animateTo,
  cardState,
  color,
  playablePulse,
  radius,
  size as sizes,
  useMotion,
  useScale,
  useTheme,
  type CardSize,
  type CardStateName,
} from '@/ui/theme';

import { CardBack } from './CardBack';
import { accentOf, CardFace } from './CardFace';
import { CardGlow } from './CardGlow';
import { spokenLabel } from './labels';

export interface CardProps {
  cardId: CardId;
  faceUp: boolean;
  size: CardSize;
  state: CardStateName;
  /** The chosen color of a played Prism (the discard's active color). */
  chosenColor?: Color;
  /** Position from the caller (an animated style from #5's timeline). */
  style?: StyleProp<AnimatedStyle<ViewStyle>>;
  /** Required. Face up cards use `card-<id>`. */
  testID: string;
}

export function Card({ cardId, faceUp, size, state, chosenColor, style, testID }: CardProps) {
  const card = cardOf(cardId);
  const scale = useScale();
  const theme = useTheme();
  const motion = useMotion();
  const tokens = cardState[state];
  const { width, height } = sizes.card[size];

  const lift = useSharedValue<number>(tokens.lift);
  const grow = useSharedValue<number>(tokens.scale);
  const glowLevel = useSharedValue<number>(tokens.glow);

  useEffect(() => {
    const target = cardState[state];
    lift.set(animateTo(target.lift, motion.spring('snappy')));
    grow.set(animateTo(target.scale, motion.spring('snappy')));
    if (state === 'playable' && !motion.reduced) {
      const pulse = motion.timing(playablePulse.duration);
      glowLevel.set(
        withSequence(
          withTiming(playablePulse.from, motion.timing('quick')),
          withRepeat(
            withSequence(
              withTiming(playablePulse.to, pulse),
              withTiming(playablePulse.from, pulse),
            ),
            -1,
          ),
        ),
      );
    } else {
      glowLevel.set(withTiming(target.glow, motion.timing('quick')));
    }
    return () => cancelAnimation(glowLevel);
  }, [state, motion, lift, grow, glowLevel]);

  const liftStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -lift.get() * scale }, { scale: grow.get() }],
  }));

  const accent = faceUp ? accentOf(card, chosenColor) : theme.cardBack.frame;
  const interactive = state === 'playable' || state === 'selected';

  return (
    <Animated.View
      style={[{ width: width * scale, height: height * scale }, style]}
      testID={testID}
      accessible
      accessibilityRole={interactive ? 'button' : 'image'}
      accessibilityLabel={spokenLabel(faceUp ? card : null, chosenColor)}
      accessibilityState={{ selected: state === 'selected', disabled: state === 'disabled' }}
    >
      <Animated.View style={[StyleSheet.absoluteFill, liftStyle]}>
        <CardGlow size={size} tint={accent} intensity={glowLevel} />
        <View
          style={[
            styles.body,
            {
              borderRadius: radius.card[size] * scale,
              borderWidth: tokens.outline * scale,
              borderColor: accent,
              opacity: tokens.bodyOpacity,
              backgroundColor: faceUp ? color.ui.cardBody : theme.cardBack.body,
            },
          ]}
        >
          {faceUp ? (
            <CardFace card={card} size={size} chosenColor={chosenColor} />
          ) : (
            <CardBack size={size} />
          )}
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  body: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
});
