// The shared close rule (spec 0014 AC-2): go back when there is history, else replace with
// Home. The match, the tutorial, the character picker, Settings and the gallery all use it.

import { router } from 'expo-router';

export function goHome(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}
