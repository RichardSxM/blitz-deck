/**
 * The card's glow: its baked white sprite shown as an image behind the body, tinted to the glow
 * color, with opacity driven on the UI thread by `intensity` (AC-5). It moves and layers with
 * its card, and costs nothing per frame beyond the opacity.
 *
 * Fallback when the bake failed: an RN shadow in the glow color.
 */
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { color, glow, radius, size as sizes, useScale, type CardSize } from '@/ui/theme';

import { useGlowSprite } from '../effects/glowStore';

export function CardGlow({
  size,
  tint,
  intensity,
}: {
  size: CardSize;
  tint: string;
  intensity: SharedValue<number>;
}) {
  const scale = useScale();
  const sprite = useGlowSprite(size);
  const { width, height } = sizes.card[size];
  const pad = glow.pad[size];

  const opacityStyle = useAnimatedStyle(() => ({ opacity: intensity.get() }));
  const shadowStyle = useAnimatedStyle(() => ({ shadowOpacity: intensity.get() }));

  if (!sprite) {
    return (
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: radius.card[size] * scale,
            backgroundColor: color.ui.cardBody,
            shadowColor: tint,
            shadowRadius: glow.sigma[size] * 1.5 * scale,
            shadowOffset: { width: 0, height: 0 },
          },
          shadowStyle,
        ]}
      />
    );
  }

  return (
    <Animated.Image
      source={{ uri: sprite }}
      pointerEvents="none"
      resizeMode="stretch"
      style={[
        {
          position: 'absolute',
          left: -pad * scale,
          top: -pad * scale,
          width: (width + pad * 2) * scale,
          height: (height + pad * 2) * scale,
          tintColor: tint,
        },
        opacityStyle,
      ]}
    />
  );
}
