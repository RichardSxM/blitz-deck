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

// Spec 0018 AC-16: AdMob. Google's sample app IDs and test ad units are public and never serve a
// real ad. Every variant uses them until your AdMob account exists (build plan step 8); then the
// production entry alone gets the real IDs, so a real ad unit can never load outside production.
interface AdUnits {
  interstitial: string;
  rewarded: string;
}

interface AdMobConfig {
  iosAppId: string;
  androidAppId: string;
  units: { ios: AdUnits; android: AdUnits };
}

const GOOGLE_SAMPLE_ADMOB: AdMobConfig = {
  iosAppId: 'ca-app-pub-3940256099942544~1458002511',
  androidAppId: 'ca-app-pub-3940256099942544~3347511713',
  units: {
    ios: {
      interstitial: 'ca-app-pub-3940256099942544/4411468910',
      rewarded: 'ca-app-pub-3940256099942544/1712485313',
    },
    android: {
      interstitial: 'ca-app-pub-3940256099942544/1033173712',
      rewarded: 'ca-app-pub-3940256099942544/5224354917',
    },
  },
};

// Google's SKAdNetwork IDs, copied from the google-mobile-ads-validate skill's reference list
// (checked with that skill before each store release, AC-21).
const GOOGLE_SKADNETWORK_IDS = [
  '22mmun2rn5.skadnetwork',
  '2fnua5tdw4.skadnetwork',
  '2u9pt9hc89.skadnetwork',
  '3qcr597p9d.skadnetwork',
  '3qy4746246.skadnetwork',
  '3rd42ekr43.skadnetwork',
  '3sh42y64q3.skadnetwork',
  '4468km3ulz.skadnetwork',
  '44jx6755aq.skadnetwork',
  '47vhws6wlr.skadnetwork',
  '4dzt52r2t5.skadnetwork',
  '4fzdc2evr5.skadnetwork',
  '578prtvx9j.skadnetwork',
  '7ug5zh24hu.skadnetwork',
  '8c4e2ghe7u.skadnetwork',
  '8s468mfl3y.skadnetwork',
  '97r2b46745.skadnetwork',
  '9t245vhmpl.skadnetwork',
  'a2p9lx4jpn.skadnetwork',
  'c3frkrj4fj.skadnetwork',
  'c6k4g5qg8m.skadnetwork',
  'cp8zw746q7.skadnetwork',
  'cstr6suwn9.skadnetwork',
  'e5fvkxwrpn.skadnetwork',
  'f38h382jlk.skadnetwork',
  'gta9lk7p23.skadnetwork',
  'hs6bdukanm.skadnetwork',
  'k674qkevps.skadnetwork',
  'kbd757ywx3.skadnetwork',
  'kbmxgpxpgc.skadnetwork',
  'klf5c3l5u5.skadnetwork',
  'ludvb6z3bs.skadnetwork',
  'mlmmfzh3r3.skadnetwork',
  'n38lu8286q.skadnetwork',
  'p78axxw29g.skadnetwork',
  'ppxm28t8ap.skadnetwork',
  's39g8k73mm.skadnetwork',
  'su67r6k2v3.skadnetwork',
  't38b2kh725.skadnetwork',
  'tl55sbb4fm.skadnetwork',
  'uw77j35x4d.skadnetwork',
  'v4nxqhlyqp.skadnetwork',
  'v72qych5uu.skadnetwork',
  'v9wttpbfk9.skadnetwork',
  'vutu7akeur.skadnetwork',
  'wg4vff78zm.skadnetwork',
  'wzmmz9fp6w.skadnetwork',
  'y5ghdn5j9k.skadnetwork',
  'yclnxrl5pm.skadnetwork',
  'ydx93a7ass.skadnetwork',
];

interface VariantConfig {
  name: string;
  id: string;
  scheme: string;
  sentryDsn: string;
  posthogKey: string | null;
  admob: AdMobConfig;
}

const VARIANTS: Record<Variant, VariantConfig> = {
  development: {
    name: 'Blitz Deck (Dev)',
    id: `${BASE_ID}.dev`,
    scheme: 'blitzdeck-dev',
    sentryDsn: `https://696a05c00669a8fe0e518bcbb66a703d@${SENTRY_INGEST}`,
    posthogKey: null,
    admob: GOOGLE_SAMPLE_ADMOB,
  },
  preview: {
    name: 'Blitz Deck (Preview)',
    id: `${BASE_ID}.preview`,
    scheme: 'blitzdeck-preview',
    sentryDsn: `https://b36450b121558e6c654fe3e1277b1dc6@${SENTRY_INGEST}`,
    posthogKey: POSTHOG_TEST_KEY,
    admob: GOOGLE_SAMPLE_ADMOB,
  },
  production: {
    name: 'Blitz Deck',
    id: BASE_ID,
    scheme: 'blitzdeck',
    sentryDsn: `https://674d95e764469866e429358378423edf@${SENTRY_INGEST}`,
    posthogKey: POSTHOG_PRODUCTION_KEY,
    // Replace with your real AdMob app IDs and units once the account exists (spec 0018 step 8).
    admob: GOOGLE_SAMPLE_ADMOB,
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
      // Spec 0018 AC-3, AC-16: AdMob with Google's consent form. No ATT: no
      // `userTrackingUsageDescription`, so the build has no NSUserTrackingUsageDescription.
      'react-native-google-mobile-ads',
      {
        iosAppId: current.admob.iosAppId,
        androidAppId: current.admob.androidAppId,
        skAdNetworkItems: GOOGLE_SKADNETWORK_IDS,
      },
    ],
    // Spec 0018 AC-16: the store purchase module (its install asks for the plugin).
    'expo-iap',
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
    // Spec 0018 AC-16: the ad units the ads service reads for this platform.
    adUnits: current.admob.units,
    eas: { projectId: '5161b2da-f395-400d-8279-90d1c6db2ce0' },
  },
});
