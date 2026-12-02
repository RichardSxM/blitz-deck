// Twist slot: Slam-In (AC-22, AC-23, built by #10).
// Owns the slam window at settle, claims, held moves, and tick step 1 (window close).
// Until #10 lands, `built` stays false and `createMatch` refuses a ruleset with this twist on.

import type { TwistSlot } from './twists';

export const slam: TwistSlot = {
  twist: 'slamIn',
  feature: '#10',
  acs: 'AC-22, AC-23',
  built: false,
};
