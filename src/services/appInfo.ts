// The app's version and build for the Settings version line (spec 0014 AC-7). The version comes
// from `app.config.ts`; the build number from the native binary (EAS keeps it remotely, so it is
// not in the config). In Expo Go the native build is Expo Go's own, so it is flagged.

import * as Application from 'expo-application';
import Constants, { ExecutionEnvironment } from 'expo-constants';

export interface AppInfo {
  version: string | null;
  build: string | null;
  isExpoGo: boolean;
}

export function getAppInfo(): AppInfo {
  return {
    version: Constants.expoConfig?.version ?? null,
    build: Application.nativeBuildVersion ?? null,
    isExpoGo: Constants.executionEnvironment === ExecutionEnvironment.StoreClient,
  };
}
