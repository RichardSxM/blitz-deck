// Spec 0014 AC-7: the version comes from the config, the build from the native binary, and
// Expo Go is flagged so its own build number is never shown.
type AppInfoModule = typeof import('../appInfo');

function load({
  version,
  build,
  environment,
}: {
  version?: string;
  build: string | null;
  environment: string;
}): AppInfoModule {
  let mod!: AppInfoModule;
  jest.isolateModules(() => {
    jest.doMock('expo-application', () => ({ nativeBuildVersion: build }));
    jest.doMock('expo-constants', () => ({
      __esModule: true,
      ExecutionEnvironment: { Bare: 'bare', Standalone: 'standalone', StoreClient: 'storeClient' },
      default: {
        expoConfig: version === undefined ? null : { version },
        executionEnvironment: environment,
      },
    }));
    mod = jest.requireActual<AppInfoModule>('../appInfo');
  });
  return mod;
}

describe('getAppInfo', () => {
  it('reads the version, the build and a standalone build', () => {
    const { getAppInfo } = load({ version: '1.0.0', build: '42', environment: 'standalone' });
    expect(getAppInfo()).toEqual({
      version: '1.0.0',
      build: '42',
      isExpoGo: false,
      isE2eBuild: false,
    });
  });

  it('flags Expo Go', () => {
    const { getAppInfo } = load({ version: '1.0.0', build: '310', environment: 'storeClient' });
    expect(getAppInfo().isExpoGo).toBe(true);
  });

  it('gives nulls when nothing is known', () => {
    const { getAppInfo } = load({ build: null, environment: 'bare' });
    expect(getAppInfo()).toEqual({
      version: null,
      build: null,
      isExpoGo: false,
      isE2eBuild: false,
    });
  });
});
