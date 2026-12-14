// The app's version and build for the Settings version line (spec 0014 AC-7). The version comes
// from `app.config.ts`; the build number from the native binary (EAS keeps it remotely, so it is
// not in the config). In Expo Go the native build is Expo Go's own, so it is flagged.

import * as Application from 'expo-application';
import Constants, { ExecutionEnvironment } from 'expo-constants';

export interface AppInfo {
  version: string | null;
  build: string | null;
  isExpoGo: boolean;
  /** Spec 0018 AC-1: the e2e build (`E2E_BUILD=1`, spec 0016) runs the fake ads and store. */
  isE2eBuild: boolean;
}

export function getAppInfo(): AppInfo {
  return {
    version: Constants.expoConfig?.version ?? null,
    build: Application.nativeBuildVersion ?? null,
    isExpoGo: Constants.executionEnvironment === ExecutionEnvironment.StoreClient,
    isE2eBuild: Constants.expoConfig?.extra?.e2eBuild === true,
  };
}
