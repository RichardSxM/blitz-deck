/**
 * `bakeGlowSprites()`: paints the card glow once, before the splash hides (AC-5).
 *
 * Each sprite is a white, blurred rounded rect at card size plus `glow.pad` on every side,
 * painted on a plain CPU surface (the path the render spike proved on the iPhone 11:
 * `Skia.Surface.Make` → `makeImageSnapshot().makeNonTextureImage()`), then encoded as a PNG
 * data URI. Cards show it as an `Image` tinted to their glow color, so glow costs nothing per
 * frame and layers with its card in a fanned hand.
 *
 * On a null surface or an encode failure the store holds `null`, cards fall back to an RN
 * shadow glow, and Sentry gets one report.
 */
import { BlurStyle, Skia } from '@shopify/react-native-skia';
import { PixelRatio } from 'react-native';

import { reportError } from '@/services/sentry';
import { glow, neutral, radius, size, type CardSize } from '@/ui/theme';

import { glowSpriteStore, type GlowSprites } from './glowStore';

const SIZES: readonly CardSize[] = ['sm', 'md', 'lg'];

function bakeOne(cardSize: CardSize, scale: number): string {
  const { width, height } = size.card[cardSize];
  const pad = glow.pad[cardSize];
  const w = width + pad * 2;
  const h = height + pad * 2;
  const surface = Skia.Surface.Make(Math.ceil(w * scale), Math.ceil(h * scale));
  if (!surface) throw new Error(`glow: no surface for ${cardSize}`);

  const canvas = surface.getCanvas();
  canvas.scale(scale, scale);
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setColor(Skia.Color(neutral.white));
  // respectCTM: the sigma is in design units and scales with the canvas.
  paint.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, glow.sigma[cardSize], true));
  const r = radius.card[cardSize];
  canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(pad, pad, width, height), r, r), paint);
  surface.flush();

  const image = surface.makeImageSnapshot().makeNonTextureImage();
  const encoded = image?.encodeToBase64();
  if (!encoded) throw new Error(`glow: encode failed for ${cardSize}`);
  return `data:image/png;base64,${encoded}`;
}

/** Bakes all three sprites once. Returns true when cards will use the baked glow. */
export function bakeGlowSprites(): boolean {
  const existing = glowSpriteStore.get();
  if (existing !== undefined) return existing !== null;
  try {
    const scale = Math.min(PixelRatio.get(), glow.bakeScaleMax);
    const sprites = Object.fromEntries(SIZES.map((s) => [s, bakeOne(s, scale)])) as GlowSprites;
    glowSpriteStore.set(sprites);
    return true;
  } catch (error) {
    glowSpriteStore.set(null);
    reportError(error, { area: 'glow', target: 'bake' });
    return false;
  }
}
