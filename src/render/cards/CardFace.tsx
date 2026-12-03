/**
 * The "neon sign" card face (spec 0003, Card face layout). Pure SVG and text: no Skia.
 *
 *  - `md`, `lg`: corner marks top left and bottom right (rotated 180°). Each mark is the face
 *    label (a digit, "+2", or a small icon) above the color shape. A big center glyph.
 *  - `sm`: no corners. The big center glyph with the color shape below it.
 *  - Prism icons use the prism gradient. Bomb uses the bomb colors and has no shape. Prism and
 *    Prism +4 show a shape only when a color was chosen.
 */
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import type { Card, Color } from '@/engine';
import { GameText } from '@/ui/GameText';
import { color, glow, symbol, type, useScale, type CardSize } from '@/ui/theme';

import { CARD_ICON_VIEWBOX, cardIcons, type CardIconName } from './icons';

/** The color a card's outline, glyph and glow use (spec 0003, glow color rule). */
export function accentOf(card: Card, chosenColor?: Color): string {
  if (card.color) return color.card[card.color].base;
  if (card.face === 'bomb') return color.bomb.glow;
  return chosenColor ? color.card[chosenColor].base : color.prism.edge;
}

/** The color whose shape the card shows, if any. */
function shapeColorOf(card: Card, chosenColor?: Color): Color | null {
  if (card.color) return card.color;
  if (card.face === 'bomb') return null;
  return chosenColor ?? null;
}

function iconOf(card: Card): CardIconName | null {
  switch (card.face) {
    case 'skip':
      return 'block';
    case 'reverse':
      return 'flip';
    case 'wild':
    case 'wild4':
      return 'prism';
    case 'bomb':
      return 'bomb';
    default:
      return null;
  }
}

export function ColorShape({ shape, size }: { shape: Color; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 12 12">
      <Path d={symbol[shape].path} fill={color.card[shape].base} />
    </Svg>
  );
}

export function CardIcon({
  name,
  size,
  tint,
  prismGradient = false,
  core,
}: {
  name: CardIconName;
  size: number;
  tint: string;
  /** Stroke with the four color prism gradient instead of `tint`. */
  prismGradient?: boolean;
  /** Bright inner tube color (the Bomb's hot core). Defaults to the tint. */
  core?: string;
}) {
  const stroke = prismGradient ? 'url(#prism)' : (core ?? tint);
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${CARD_ICON_VIEWBOX} ${CARD_ICON_VIEWBOX}`}>
      {prismGradient && (
        <Defs>
          <LinearGradient id="prism" x1="0" y1="0" x2="1" y2="1">
            {color.prism.stops.map((stop, i) => (
              <Stop key={stop} offset={i / (color.prism.stops.length - 1)} stopColor={stop} />
            ))}
          </LinearGradient>
        </Defs>
      )}
      {/* A wide, faint tube under the main stroke: the SVG glow. */}
      <Path
        d={cardIcons[name]}
        stroke={prismGradient ? 'url(#prism)' : tint}
        strokeOpacity={0.35}
        strokeWidth={8}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <Path
        d={cardIcons[name]}
        stroke={stroke}
        strokeWidth={3.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

function Glyph({
  card,
  size,
  numeral,
  accent,
  glowRadius,
}: {
  card: Card;
  size: number;
  numeral: number;
  accent: string;
  glowRadius: number;
}) {
  const icon = iconOf(card);
  const prism = card.face === 'wild' || card.face === 'wild4';
  if (!icon) {
    // 6 and 9 get an underline so they never swap when a card lies rotated (critique F6).
    const turnable = card.face === 6 || card.face === 9;
    return (
      <GameText
        fixed
        family="display"
        weight={700}
        size={numeral}
        color={accent}
        glow={{ color: accent, radius: glowRadius }}
        style={[styles.numeral, turnable && styles.underline]}
      >
        {typeof card.face === 'number' ? String(card.face) : '+2'}
      </GameText>
    );
  }
  return (
    <CardIcon
      name={icon}
      size={size}
      tint={accent}
      prismGradient={prism && accent === color.prism.edge}
      core={card.face === 'bomb' ? color.bomb.core : undefined}
    />
  );
}

function Corner({
  card,
  accent,
  shape,
  scale,
  flipped,
}: {
  card: Card;
  accent: string;
  shape: Color | null;
  scale: number;
  flipped: boolean;
}) {
  const corner = type.cardNumeral.corner;
  return (
    <View
      style={[styles.corner, flipped ? styles.cornerFlipped : styles.cornerTop, { gap: 2 * scale }]}
    >
      <Glyph
        card={card}
        size={corner * 1.2 * scale}
        numeral={corner}
        accent={accent}
        glowRadius={glow.textShadowRadius.sm}
      />
      {/* Prism +4 says "+4" in its corner too: in a fanned hand the corner is all you see (F1). */}
      {card.face === 'wild4' && (
        <GameText
          fixed
          family="display"
          weight={700}
          size={corner * 0.8}
          color={accent}
          glow={{ color: accent, radius: glow.textShadowRadius.sm / 2 }}
          style={styles.numeral}
        >
          +4
        </GameText>
      )}
      {shape && <ColorShape shape={shape} size={corner * 0.7 * scale} />}
    </View>
  );
}

export function CardFace({
  card,
  size,
  chosenColor,
}: {
  card: Card;
  size: CardSize;
  chosenColor?: Color;
}) {
  const scale = useScale();
  const accent = accentOf(card, chosenColor);
  const shape = shapeColorOf(card, chosenColor);
  const numeral = type.cardNumeral[size];
  const glowRadius = glow.textShadowRadius[size];
  const inset = (size === 'lg' ? 8 : 5) * scale;
  const isPrism4 = card.face === 'wild4';
  const centerIcon = numeral * (isPrism4 ? 0.75 : 0.95) * scale;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={styles.center}>
        <Glyph
          card={card}
          size={centerIcon}
          numeral={numeral}
          accent={accent}
          glowRadius={glowRadius}
        />
        {isPrism4 && (
          <GameText
            fixed
            family="display"
            weight={700}
            size={numeral * 0.42}
            color={accent === color.prism.edge ? color.prism.edge : accent}
            glow={{ color: accent, radius: glowRadius / 2 }}
          >
            +4
          </GameText>
        )}
        {size === 'sm' && shape && <ColorShape shape={shape} size={9 * scale} />}
      </View>
      {size !== 'sm' && (
        <>
          <View style={[styles.cornerBox, { top: inset, left: inset }]}>
            <Corner card={card} accent={accent} shape={shape} scale={scale} flipped={false} />
          </View>
          <View style={[styles.cornerBox, { bottom: inset, right: inset }]}>
            <Corner card={card} accent={accent} shape={shape} scale={scale} flipped />
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  numeral: { includeFontPadding: false },
  underline: { textDecorationLine: 'underline' },
  cornerBox: { position: 'absolute' },
  corner: { alignItems: 'center' },
  cornerTop: {},
  cornerFlipped: { transform: [{ rotate: '180deg' }] },
});
