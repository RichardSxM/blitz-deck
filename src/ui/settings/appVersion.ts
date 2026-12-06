// The Settings version line (spec 0014 AC-7): `Blitz Deck <version> (build <build>)`. The build
// part is left out when unknown or in Expo Go (where it would be Expo Go's own build); with no
// version at all it reads just `Blitz Deck`.

import type { AppInfo } from '@/services/appInfo';

export const APP_NAME = 'Blitz Deck';

export function appVersionLabel({ version, build, isExpoGo }: AppInfo): string {
  if (!version) return APP_NAME;
  const withBuild = build && !isExpoGo ? ` (build ${build})` : '';
  return `${APP_NAME} ${version}${withBuild}`;
}
