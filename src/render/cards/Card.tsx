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
 *
 * `hint` adds the chain starter edge (spec 0007, AC-15): a dashed "linked" tube in the card's
 * color just outside its outline, riding the same lift. The accessibility action props pass
 * through to the card's accessible element (chain actions, AC-16).
 */
import { useEffect } from 'react';
import {
  StyleSheet,
  View,
  type AccessibilityActionEvent,
  type AccessibilityActionInfo,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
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
  chain,
  color,
  glow,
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
  /** Show the chain starter edge (spec 0007, AC-15). */
  hint?: boolean;
  accessibilityActions?: readonly AccessibilityActionInfo[];
  onAccessibilityAction?: (event: AccessibilityActionEvent) => void;
  /** Words added to the spoken label, after a comma (your slam twin's "twin", spec 0009 AC-16). */
  labelSuffix?: string;
}

export function Card({
  cardId,
  faceUp,
  size,
  state,
  chosenColor,
  style,
  testID,
  hint = false,
  accessibilityActions,
  onAccessibilityAction,
  labelSuffix,
}: CardProps) {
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
      accessibilityLabel={
        spokenLabel(faceUp ? card : null, chosenColor) + (labelSuffix ? `, ${labelSuffix}` : '')
      }
      accessibilityState={{ selected: state === 'selected', disabled: state === 'disabled' }}
      accessibilityActions={accessibilityActions}
      onAccessibilityAction={onAccessibilityAction}
    >
      <Animated.View style={[StyleSheet.absoluteFill, liftStyle]}>
        <CardGlow size={size} tint={accent} intensity={glowLevel} />
        {hint && (
          <View
            pointerEvents="none"
            testID={`${testID}-chain-hint`}
            style={[
              styles.hint,
              {
                top: -chain.hintGap * scale,
                bottom: -chain.hintGap * scale,
                left: -chain.hintGap * scale,
                right: -chain.hintGap * scale,
                borderRadius: (radius.card[size] + chain.hintGap) * scale,
                borderWidth: chain.hintStroke * scale,
                borderColor: accent,
                boxShadow: `0px 0px ${glow.textShadowRadius[size] * scale}px ${accent}`,
              },
            ]}
          />
        )}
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
  hint: { position: 'absolute', borderStyle: 'dashed' },
});
