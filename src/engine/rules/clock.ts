// Twist slot: Shot Clock (AC-21, built by #11).
// Owns turn and draw decision deadlines at settle, and tick step 4 (timeouts).
// Until #11 lands, `built` stays false and `createMatch` refuses a ruleset with this twist on.

import type { TwistSlot } from './twists';

export const clock: TwistSlot = { twist: 'shotClock', feature: '#11', acs: 'AC-21', built: false };
