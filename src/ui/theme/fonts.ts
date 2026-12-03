/**
 * `useAppFonts()`: loads Chakra Petch (600, 700) and Inter (400, 600) for RN text (expo-font)
 * and for Skia (a typeface provider), before the first screen (AC-11).
 *
 * Kept out of the `@/ui/theme` barrel because it imports Skia. Only the root layout and the
 * Design Gallery's Skia sample import it.
 *
 * Skia's own `useFonts` never reports a failed load, so this file loads the Skia faces itself
 * and catches errors: a failure reports to Sentry and leaves the system font in place.
 */
import { ChakraPetch_600SemiBold } from '@expo-google-fonts/chakra-petch/600SemiBold';
import { ChakraPetch_700Bold } from '@expo-google-fonts/chakra-petch/700Bold';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Skia, type SkTypefaceFontProvider } from '@shopify/react-native-skia';
import { useFonts } from 'expo-font';
import { useEffect } from 'react';
import { Image } from 'react-native';

import { reportError } from '@/services/sentry';

import { fontStatus } from './fontState';
import { createStore, useStore } from './store';
import { type } from './tokens';

/** expo-font registers each font under its asset key (the `fontFamily` RN text uses). */
const RN_FONTS = {
  ChakraPetch_600SemiBold,
  ChakraPetch_700Bold,
  Inter_400Regular,
  Inter_600SemiBold,
} satisfies Record<(typeof type.family)[keyof typeof type.family]['assets'][number], number>;

/** Skia registers faces under the family `name` ("Chakra Petch", "Inter"). */
const SKIA_FONTS: Record<string, number[]> = {
  [type.family.display.name]: [ChakraPetch_600SemiBold, ChakraPetch_700Bold],
  [type.family.ui.name]: [Inter_400Regular, Inter_600SemiBold],
};

const skiaFontStore = createStore<SkTypefaceFontProvider | null>(null);
let skiaLoadStarted = false;

async function loadSkiaFonts(): Promise<SkTypefaceFontProvider> {
  const provider = Skia.TypefaceFontProvider.Make();
  const loads = Object.entries(SKIA_FONTS).flatMap(([family, modules]) =>
    modules.map(async (mod) => {
      const uri = Image.resolveAssetSource(mod)?.uri;
      if (!uri) throw new Error(`Skia font asset not found for ${family}`);
      const data = await Skia.Data.fromURI(uri);
      const face = Skia.Typeface.MakeFreeTypeFaceFromData(data);
      if (!face) throw new Error(`Skia could not read a ${family} face`);
      return [family, face] as const;
    }),
  );
  for (const [family, face] of await Promise.all(loads)) provider.registerFont(face, family);
  return provider;
}

function startSkiaFonts(): void {
  if (skiaLoadStarted) return;
  skiaLoadStarted = true;
  loadSkiaFonts()
    .then((provider) => skiaFontStore.set(provider))
    .catch((error: unknown) => reportError(error, { area: 'fonts', target: 'skia' }));
}

export interface AppFonts {
  /** True once RN fonts loaded or failed (either way the first screen can show). */
  ready: boolean;
  /** Skia typeface provider, or null while loading or after a failure. */
  skiaFonts: SkTypefaceFontProvider | null;
}

export function useAppFonts(): AppFonts {
  const [loaded, error] = useFonts(RN_FONTS);
  const skiaFonts = useStore(skiaFontStore);

  useEffect(() => {
    startSkiaFonts();
  }, []);

  useEffect(() => {
    if (loaded) fontStatus.set('ready');
  }, [loaded]);

  useEffect(() => {
    if (!error) return;
    fontStatus.set('failed');
    reportError(error, { area: 'fonts', target: 'rn' });
  }, [error]);

  return { ready: loaded || Boolean(error), skiaFonts };
}

/** For the gallery's Skia text sample: the loaded provider, or null. */
export function useSkiaFonts(): SkTypefaceFontProvider | null {
  return useStore(skiaFontStore);
}
