// Twist slot: Blitz Meter and powers (AC-20, built by #8).
// Owns meter fills, firePower, the test.surge power, and the turn clock restart.
// Until #8 lands, `built` stays false and `createMatch` refuses a ruleset with this twist on.

import type { TwistSlot } from './twists';

export const meter: TwistSlot = { twist: 'meter', feature: '#8', acs: 'AC-20', built: false };
