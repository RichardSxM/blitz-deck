// Twist slot: Combo chains (AC-19, built by #8).
// Owns run and set validation in play, action sets, and chainNext beyond one card.
// Until #8 lands, `built` stays false and `createMatch` refuses a ruleset with this twist on.

import type { TwistSlot } from './twists';

export const chains: TwistSlot = { twist: 'chains', feature: '#8', acs: 'AC-19', built: false };
