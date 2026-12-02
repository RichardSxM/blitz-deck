// Twist slot: Hot Potato Bomb (AC-24, built by #12).
// Owns lighting, passing, explodesAt at settle, and tick step 3 (the blast).
// Until #12 lands, `built` stays false and `createMatch` refuses a ruleset with this twist on.

import type { TwistSlot } from './twists';

export const bomb: TwistSlot = { twist: 'bomb', feature: '#12', acs: 'AC-24', built: false };
