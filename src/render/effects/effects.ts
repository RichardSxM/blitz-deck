/**
 * `useEffects()`: the active effect budgets (AC-9, AC-10). `effects[tier]`, with everything
 * zeroed or off under Reduce Motion. Card glow is not an effect here: it never turns off.
 */
import { useReducedMotion } from 'react-native-reanimated';

import { effects, type EffectsTier } from '@/ui/theme';

import { useEffectsTier } from './tier';

export interface EffectBudgets {
  particleBudget: number;
  gridShimmer: boolean;
  screenShake: boolean;
  tier: EffectsTier;
}

export function effectsFor(tier: EffectsTier, reducedMotion: boolean): EffectBudgets {
  if (reducedMotion) return { particleBudget: 0, gridShimmer: false, screenShake: false, tier };
  return { ...effects[tier], tier };
}

export function useEffects(): EffectBudgets {
  return effectsFor(useEffectsTier(), useReducedMotion());
}
