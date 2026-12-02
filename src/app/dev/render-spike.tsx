import Constants from 'expo-constants';
import { Redirect } from 'expo-router';

import { RenderSpike } from '@/render/spike/RenderSpike';

/** Throwaway scaffold route (spec 0001). Never reachable in production builds. */
export default function RenderSpikeScreen() {
  if (Constants.expoConfig?.extra?.appVariant === 'production') {
    return <Redirect href="/" />;
  }
  return <RenderSpike />;
}
