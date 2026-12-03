/** Proves the display font loaded into Skia too (AC-11): one line drawn in a Skia canvas. */
import { Canvas, FontStyle, Skia, Text } from '@shopify/react-native-skia';
import { useMemo } from 'react';

import { GameText } from '@/ui/GameText';
import { color, type, useScale } from '@/ui/theme';
import { useSkiaFonts } from '@/ui/theme/fonts';

const SAMPLE = 'BLITZ! 0123456789';
const SIZE = 28;

export function SkiaTypeSample() {
  const scale = useScale();
  const fonts = useSkiaFonts();
  const font = useMemo(() => {
    if (!fonts) return null;
    const face = fonts.matchFamilyStyle(type.family.display.name, FontStyle.Bold);
    return Skia.Font(face, SIZE * scale);
  }, [fonts, scale]);

  if (!font) {
    return (
      <GameText variant="caption" color={color.ui.inkDim} testID="skia-type-sample">
        Skia font not loaded (system font fallback)
      </GameText>
    );
  }
  return (
    <Canvas
      style={{ height: SIZE * 1.5 * scale, width: '100%' }}
      testID="skia-type-sample"
      accessibilityLabel={`Skia text sample: ${SAMPLE}`}
    >
      <Text x={0} y={SIZE * 1.1 * scale} text={SAMPLE} font={font} color={color.card.c.base} />
    </Canvas>
  );
}
