import Constants from 'expo-constants';
import { Redirect } from 'expo-router';

import { DevAdsPanel } from '@/ui/ads/DevAdsPanel';

/** Dev only ad pacing controls (spec 0018 AC-17). Redirects home in production builds only. */
export default function DevAdsScreen() {
  if (Constants.expoConfig?.extra?.appVariant === 'production') {
    return <Redirect href="/" />;
  }
  return <DevAdsPanel />;
}
