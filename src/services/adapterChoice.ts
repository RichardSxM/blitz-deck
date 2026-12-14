// Spec 0018 AC-1: which adapter the ads and purchases services use, picked once at load. The
// production variant always gets the native SDKs, whatever the flags say (checked first, so it
// never throws). Expo Go and the e2e build get the fakes. Jest mocks this module to `fake` in
// `jest.setup.js`.

import { getAppInfo } from './appInfo';
import { isProduction } from './variant';

export type AdapterKind = 'native' | 'fake';

export function chooseAdapter(): AdapterKind {
  if (isProduction) return 'native';
  try {
    const info = getAppInfo();
    return info.isExpoGo || info.isE2eBuild ? 'fake' : 'native';
  } catch {
    return 'native';
  }
}
