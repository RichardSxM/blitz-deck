// The twist registry (spec 0002, build plan task 11). Each twist's rules live in their
// own module, and the one reducer calls them in a fixed order. A twist feature flips its
// slot to `built: true` when its rules and tests land.

import type { Ruleset, TwistKey, Twists } from '../types';
import { bomb } from './bomb';
import { chains } from './chains';
import { clock } from './clock';
import { meter } from './meter';
import { slam } from './slam';

export interface TwistSlot {
  twist: TwistKey;
  feature: string;
  acs: string;
  built: boolean;
}

export const TWIST_SLOTS: readonly TwistSlot[] = [chains, meter, slam, clock, bomb];

/**
 * Every twist whose rules are built, switched on (spec 0007 AC-3). Blitz mode resolves its
 * ruleset from this, so a twist joins Blitz on its own the day its slot flips to built.
 */
export function builtTwists(): Partial<Twists> {
  const out: Partial<Twists> = {};
  for (const slot of TWIST_SLOTS) if (slot.built) out[slot.twist] = true;
  return out;
}

/** Twists switched on in `rules` whose rules are not built yet. */
export function unbuiltTwists(rules: Ruleset): TwistSlot[] {
  return TWIST_SLOTS.filter((slot) => rules.twists[slot.twist] && !slot.built);
}
