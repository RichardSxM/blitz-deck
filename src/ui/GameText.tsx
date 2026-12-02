/**
 * `GameText`: the only text component UI code uses (spec 0003, Accessibility contract).
 * Sizes come from `type.scale` in design units. OS text scaling is capped at `type.maxScale`
 * (1.3×). Card and HUD count text pass `fixed` to opt out of OS scaling entirely.
 */
import { Text, type TextProps, type TextStyle } from 'react-native';

import {
  color as palette,
  fontFamilyFor,
  type,
  useFontStatus,
  useScale,
  type FamilyName,
  type TypeVariant,
} from '@/ui/theme';

export interface GameTextProps extends Omit<TextProps, 'style' | 'allowFontScaling'> {
  variant?: TypeVariant;
  /** Text color (a token value). Defaults to `color.ui.ink`. */
  color?: string;
  /** Overrides the variant's size, in design units (card numerals use this). */
  size?: number;
  /** Overrides the variant's family. */
  family?: FamilyName;
  /** Overrides the variant's weight. */
  weight?: 400 | 600 | 700;
  /** Opt out of OS text scaling (card faces, HUD counts). */
  fixed?: boolean;
  /** Neon text glow: a token color and a radius in design units. */
  glow?: { color: string; radius: number };
  /** Inter tabular figures, for counts that must not jitter. */
  tabular?: boolean;
  align?: TextStyle['textAlign'];
  style?: TextProps['style'];
}

export function GameText({
  variant = 'body',
  color = palette.ui.ink,
  size,
  family,
  weight,
  fixed = false,
  glow,
  tabular = false,
  align,
  style,
  children,
  ...rest
}: GameTextProps) {
  const scale = useScale();
  const fonts = useFontStatus();
  const spec = type.scale[variant];
  const fam = family ?? spec.family;
  const wt = weight ?? spec.weight;
  const fontSize = (size ?? spec.size) * scale;
  // iOS clips a text shadow to the Text's own bounds, which drew a hard rectangle behind every
  // glowing label (critique F2). Pad the text by the glow radius so the glow has room to paint,
  // and cancel the padding with an equal negative margin so the layout does not move.
  const glowRoom = glow ? glow.radius * scale : 0;

  const base: TextStyle = {
    color,
    fontSize,
    textAlign: align,
    // Registered families only; until fonts load (or if they fail) use the system font.
    ...(fonts === 'ready'
      ? { fontFamily: fontFamilyFor(fam, wt) }
      : { fontWeight: String(wt) as TextStyle['fontWeight'] }),
    ...(tabular ? { fontVariant: ['tabular-nums'] } : null),
    ...(glow
      ? {
          textShadowColor: glow.color,
          textShadowRadius: glow.radius * scale,
          textShadowOffset: { width: 0, height: 0 },
          padding: glowRoom,
          margin: -glowRoom,
        }
      : null),
  };

  return (
    <Text
      {...rest}
      allowFontScaling={!fixed}
      maxFontSizeMultiplier={fixed ? undefined : type.maxScale}
      style={[base, style]}
    >
      {children}
    </Text>
  );
}
