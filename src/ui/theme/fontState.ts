/**
 * Which font families text may use. Skia free on purpose, so `GameText` and `Card` tests never
 * load Skia. `useAppFonts()` (fonts.ts) writes it; until fonts are ready, or if they fail,
 * text falls back to the system font (AC-11) instead of naming an unregistered family.
 */
import { createStore, useStore } from './store';
import { type, type FamilyName } from './tokens';

export type FontStatus = 'loading' | 'ready' | 'failed';

export const fontStatus = createStore<FontStatus>('loading');

export function useFontStatus(): FontStatus {
  return useStore(fontStatus);
}

/** The registered font family for a family and weight (expo-font registers each asset key). */
export function fontFamilyFor(family: FamilyName, weight: number): string {
  const [regular, bold] = type.family[family].assets;
  return weight >= 700 || (family === 'ui' && weight >= 600) ? bold : regular;
}
