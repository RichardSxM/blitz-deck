/**
 * The card back: a tilted "BLITZ!" wordmark glowing on a dark body inside a thin neon frame.
 * Every color comes from the active theme (AC-12), so a new back needs no component edits.
 * Only the BLITZ! wordmark appears (originality checklist item 4).
 *
 * An unlocked back with baked art (spec 0015 AC-15) draws its image over the whole card instead,
 * on its body color while it loads. The image is baked at the `lg` size and scaled down for the
 * others; the card clips its corners.
 */
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { GameText } from '@/ui/GameText';
import { glow, radius, useScale, useTheme, type CardSize } from '@/ui/theme';

// `sm` is 8 so the tilted wordmark stays inside the frame on a 44 wide card (critique F8).
const WORDMARK = { sm: 8, md: 18, lg: 28 } as const;
const FRAME_INSET = { sm: 3, md: 5, lg: 8 } as const;

export function CardBack({ size }: { size: CardSize }) {
  const scale = useScale();
  const theme = useTheme();
  const inset = FRAME_INSET[size] * scale;
  const { image } = theme.cardBack;
  if (image !== undefined) {
    return (
      <View
        style={[StyleSheet.absoluteFill, { backgroundColor: theme.cardBack.body }]}
        pointerEvents="none"
      >
        <Image
          testID="card-back-art"
          source={image}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={0}
          accessible={false}
        />
      </View>
    );
  }
  return (
    <View
      style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: theme.cardBack.body }]}
      pointerEvents="none"
    >
      <View
        style={[
          styles.frame,
          {
            top: inset,
            left: inset,
            right: inset,
            bottom: inset,
            borderColor: theme.cardBack.frame,
            borderWidth: Math.max(1, scale),
            borderRadius: Math.max(2, (radius.card[size] - FRAME_INSET[size] / 2) * scale),
          },
        ]}
      />
      <GameText
        fixed
        family="display"
        weight={700}
        size={WORDMARK[size]}
        color={theme.cardBack.logo}
        glow={{ color: theme.cardBack.logo, radius: glow.textShadowRadius[size] }}
        style={styles.wordmark}
      >
        BLITZ!
      </GameText>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  frame: { position: 'absolute', opacity: 0.8 },
  wordmark: { transform: [{ rotate: '-14deg' }], letterSpacing: 1 },
});
