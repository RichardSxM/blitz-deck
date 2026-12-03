/**
 * The baked glow sprites, one white PNG per card size (AC-5). Skia free on purpose: `Card` and
 * `CardGlow` read from here, so card tests never load Skia. `bakeGlowSprites()` writes it.
 */
import { createStore, useStore, type CardSize } from '@/ui/theme';

export type GlowSprites = Record<CardSize, string>;

/** `undefined` = not baked yet, `null` = bake failed (cards use the shadow fallback). */
export const glowSpriteStore = createStore<GlowSprites | null | undefined>(undefined);

export function useGlowSprite(size: CardSize): string | null {
  return useStore(glowSpriteStore)?.[size] ?? null;
}
