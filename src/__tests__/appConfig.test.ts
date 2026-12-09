// Spec 0018 AC-3, AC-16, AC-1: the app config per variant. No variant asks for tracking (no ATT
// package, no usage string); every non production variant runs Google's sample app IDs and test
// ad units; the AdMob plugin carries Google's SKAdNetwork list; `E2E_BUILD=1` sets the e2e flag.
import type { ExpoConfig } from 'expo/config';

type Variant = 'development' | 'preview' | 'production';

const GOOGLE_SAMPLE_PUBLISHER = 'ca-app-pub-3940256099942544';

function configFor(variant: Variant, env: Record<string, string> = {}): ExpoConfig {
  const saved = { ...process.env };
  process.env.APP_VARIANT = variant;
  Object.assign(process.env, env);
  try {
    let config: ExpoConfig | null = null;
    jest.isolateModules(() => {
      const make = jest.requireActual<{
        default: (c: { config: Partial<ExpoConfig> }) => ExpoConfig;
      }>('../../app.config').default;
      config = make({ config: {} });
    });
    return config!;
  } finally {
    process.env = saved;
  }
}

function adsPlugin(config: ExpoConfig): Record<string, unknown> {
  const entry = (config.plugins ?? []).find(
    (p) => Array.isArray(p) && p[0] === 'react-native-google-mobile-ads',
  ) as [string, Record<string, unknown>] | undefined;
  return entry![1];
}

const VARIANTS: Variant[] = ['development', 'preview', 'production'];

describe.each(VARIANTS)('the %s config', (variant) => {
  const config = configFor(variant);

  it('asks for no tracking (AC-3)', () => {
    const text = JSON.stringify(config);
    expect(text).not.toMatch(/tracking-transparency|NSUserTrackingUsageDescription|AD_ID/i);
    expect(adsPlugin(config)).not.toHaveProperty('userTrackingUsageDescription');
  });

  it('adds the AdMob plugin with app IDs and the SKAdNetwork list, and expo-iap (AC-16)', () => {
    const plugin = adsPlugin(config);
    expect(plugin.iosAppId).toMatch(/^ca-app-pub-\d+~\d+$/);
    expect(plugin.androidAppId).toMatch(/^ca-app-pub-\d+~\d+$/);
    const items = plugin.skAdNetworkItems as string[];
    expect(items.length).toBeGreaterThanOrEqual(50);
    expect(items.every((id) => /^[a-z0-9]+\.skadnetwork$/.test(id))).toBe(true);
    expect(new Set(items).size).toBe(items.length);
    expect(config.plugins).toContain('expo-iap');
  });

  it('puts this variant’s ad units in extra', () => {
    const units = config.extra?.adUnits as Record<string, Record<string, string>>;
    for (const platform of ['ios', 'android']) {
      expect(units[platform]!.interstitial).toMatch(/^ca-app-pub-\d+\/\d+$/);
      expect(units[platform]!.rewarded).toMatch(/^ca-app-pub-\d+\/\d+$/);
    }
  });
});

describe('test IDs outside production (AC-16)', () => {
  it.each<Variant>(['development', 'preview'])('%s runs only Google sample IDs', (variant) => {
    const config = configFor(variant);
    const plugin = adsPlugin(config);
    const ids = [
      plugin.iosAppId,
      plugin.androidAppId,
      ...Object.values(config.extra?.adUnits as Record<string, Record<string, string>>).flatMap(
        (u) => Object.values(u),
      ),
    ] as string[];
    expect(ids.every((id) => id.startsWith(GOOGLE_SAMPLE_PUBLISHER))).toBe(true);
  });
});

describe('the e2e flag (AC-1)', () => {
  it('is off by default and on with E2E_BUILD=1', () => {
    expect(configFor('development').extra?.e2eBuild).toBe(false);
    expect(configFor('development', { E2E_BUILD: '1' }).extra?.e2eBuild).toBe(true);
  });
});
