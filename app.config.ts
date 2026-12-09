import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Three app variants install side by side (spec 0001, Config row).
 * APP_VARIANT is set per build profile in eas.json; local runs default to development.
 * The final reverse domain ID is decided in feature #20 before the first store build.
 */
type Variant = 'development' | 'preview' | 'production';

const variant: Variant = (() => {
  const raw = process.env.APP_VARIANT;
  return raw === 'preview' || raw === 'production' ? raw : 'development';
})();

const BASE_ID = 'com.example.blitzdeck';

// Sentry DSNs are public (they only say where to send events), so they live here, one per variant.
// EXPO_PUBLIC_SENTRY_DSN overrides them if set.
const SENTRY_INGEST = 'o4509191793606656.ingest.de.sentry.io/4512529208967248';

// PostHog project keys are public write only keys, like the DSNs (spec 0017 AC-12): production
// sends to the production project, preview to the test project, and development to none.
// EXPO_PUBLIC_POSTHOG_KEY overrides them if set (`pnpm start:go:analytics` sets the test key).
const POSTHOG_PRODUCTION_KEY = 'phc_mLtDd5YmPyfL4p75e2DiomnXhDm6sjSgTRc9TeY4BP7S';
const POSTHOG_TEST_KEY = 'phc_tkxZKCdCPSn2onAibqD9mkDseogZHUvU2xnpms3vapnT';

interface VariantConfig {
  name: string;
  id: string;
  scheme: string;
  sentryDsn: string;
  posthogKey: string | null;
}

const VARIANTS: Record<Variant, VariantConfig> = {
  development: {
    name: 'Blitz Deck (Dev)',
    id: `${BASE_ID}.dev`,
    scheme: 'blitzdeck-dev',
    sentryDsn: `https://696a05c00669a8fe0e518bcbb66a703d@${SENTRY_INGEST}`,
    posthogKey: null,
  },
  preview: {
    name: 'Blitz Deck (Preview)',
    id: `${BASE_ID}.preview`,
    scheme: 'blitzdeck-preview',
    sentryDsn: `https://b36450b121558e6c654fe3e1277b1dc6@${SENTRY_INGEST}`,
    posthogKey: POSTHOG_TEST_KEY,
  },
  production: {
    name: 'Blitz Deck',
    id: BASE_ID,
    scheme: 'blitzdeck',
    sentryDsn: `https://674d95e764469866e429358378423edf@${SENTRY_INGEST}`,
    posthogKey: POSTHOG_PRODUCTION_KEY,
  },
};

const current = VARIANTS[variant];

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: current.name,
  slug: 'blitz-deck',
  owner: 'nonyuhfb',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: current.scheme,
  // Neon arcade is a dark only look. Splash and window colors mirror themes.neonGrid.table.bg
  // in src/ui/theme/tokens.ts (spec 0003); change them together.
  userInterfaceStyle: 'dark',
  backgroundColor: '#0b0820',
  ios: {
    bundleIdentifier: current.id,
    supportsTablet: false,
    icon: './assets/expo.icon',
  },
  android: {
    package: current.id,
    adaptiveIcon: {
      backgroundColor: '#0b0820',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  plugins: [
    'expo-router',
    // Spec 0017: PostHog's peer for the device locale. Listed as its install asks; with no
    // options it adds no permission and no usage string.
    'expo-localization',
    // Spec 0014 AC-6: the in app browser for the legal pages. With no options it changes nothing
    // native; listed as its install asks.
    'expo-web-browser',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#0b0820',
        image: './assets/images/splash-icon.png',
        imageWidth: 76,
      },
    ],
    [
      'expo-build-properties',
      {
        // Spec 0001: the higher of the SDK floor and API 26 / iOS 15.1.
        // SDK 58's own floor is iOS 16.4, so only Android needs raising.
        android: { minSdkVersion: 26 },
      },
    ],
    [
      // Spec 0012 (Security model): playback only. No background audio, no Android foreground
      // service and no permissions, so the build adds no usage strings. expo-audio's own plugin
      // is left out on purpose: playback needs none of it, and it would add a microphone string.
      'react-native-audio-api',
      { iosBackgroundMode: false, androidForegroundService: false, androidPermissions: [] },
    ],
    [
      '@sentry/react-native/expo',
      {
        url: 'https://sentry.io/',
        // Source map upload authenticates with SENTRY_AUTH_TOKEN (EAS env var, never committed).
        organization: process.env.SENTRY_ORG ?? 'webapprich',
        project: process.env.SENTRY_PROJECT ?? 'blitz-deck',
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  extra: {
    appVariant: variant,
    sentryDsn: process.env.EXPO_PUBLIC_SENTRY_DSN ?? current.sentryDsn,
    posthogKey: process.env.EXPO_PUBLIC_POSTHOG_KEY ?? current.posthogKey,
    // Spec 0016 and spec 0018 AC-1: the e2e build swaps in the fake ads and store.
    e2eBuild: process.env.E2E_BUILD === '1',
    eas: { projectId: '5161b2da-f395-400d-8279-90d1c6db2ce0' },
  },
});
