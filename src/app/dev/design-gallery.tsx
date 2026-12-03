import Constants from 'expo-constants';
import { Redirect } from 'expo-router';

import { DesignGallery } from '@/ui/gallery/DesignGallery';

/** Dev only Design Gallery (spec 0003, AC-13). Redirects home in production builds only. */
export default function DesignGalleryScreen() {
  if (Constants.expoConfig?.extra?.appVariant === 'production') {
    return <Redirect href="/" />;
  }
  return <DesignGallery />;
}
