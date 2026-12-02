import type { Preset, Ruleset, RulesOverrides, Twists } from './types';

const DEFAULTS: Omit<Ruleset, 'twists'> = {
  seats: 4,
  handSize: 7,
  turnMs: 6000,
  drawDecisionMs: 3000,
  slamWindowMs: 1200,
  blitzCallMs: 2000,
  blitzPenalty: 2,
  fuseMinMs: 15000,
  fuseMaxMs: 25000,
  meterMax: 5,
  matchCapMs: 1_800_000,
  turnCap: 2000,
  maxSettleMs: 5000,
};

function presetTwists(preset: Preset): Twists {
  const on = preset === 'blitz';
  return { chains: on, meter: on, slamIn: on, shotClock: on, bomb: on };
}

/** A full ruleset: `classic` has every twist off, `blitz` every twist on (AC-16). */
export function resolveRules(preset: Preset, overrides: RulesOverrides = {}): Ruleset {
  const { twists, ...rest } = overrides;
  return { ...DEFAULTS, ...rest, twists: { ...presetTwists(preset), ...twists } };
}
