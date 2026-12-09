// Spec 0018 AC-4: the results panel's Rematch and Home go through this. When a between match ad
// is due it plays first and the action runs when it closes, fails, or hasn't opened in 3 s. When
// none is due the action runs at once. A second tap while the ad is opening does nothing. Only
// the two `ResultPanel` callbacks use it: the pause menu, the error panel and the tutorial never
// do (AC-15).

import { useCallback, useRef } from 'react';

import {
  interstitialWouldShow,
  maybeShowInterstitial,
  type InterstitialPlacement,
} from '@/services/ads';

export function useAdGate(): (placement: InterstitialPlacement, action: () => void) => void {
  const busy = useRef(false);
  return useCallback((placement, action) => {
    if (busy.current) return;
    if (!interstitialWouldShow()) {
      action();
      return;
    }
    busy.current = true;
    void maybeShowInterstitial(placement).then(() => {
      busy.current = false;
      action();
    });
  }, []);
}
