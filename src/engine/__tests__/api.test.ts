// The public engine surface (spec 0002, Decision and API surface). Bots (#6), the runner
// (#5) and the twist features build against these names, so losing one is a breaking change.

import {
  apply,
  cardOf,
  chainNext,
  createMatch,
  deriveSeed,
  ENGINE_VERSION,
  ERROR_CODES,
  legalPlays,
  nextDeadline,
  resolveRules,
  simulate,
  view,
} from '../index';

describe('public engine API', () => {
  it.each(
    Object.entries({
      createMatch,
      apply,
      view,
      nextDeadline,
      legalPlays,
      chainNext,
      resolveRules,
      cardOf,
      simulate,
      deriveSeed,
    }),
  )('exports %s as a function', (_name, fn) => {
    expect(typeof fn).toBe('function');
  });

  it('exports ENGINE_VERSION as a positive integer', () => {
    expect(Number.isInteger(ENGINE_VERSION)).toBe(true);
    expect(ENGINE_VERSION).toBeGreaterThanOrEqual(1);
  });

  it('lists exactly the 29 error codes the specs name', () => {
    // covers: AC-12 (typed error codes); spec 0008 AC-2 adds NO_TARGET and BAD_POWER_ARGS
    expect([...ERROR_CODES].sort()).toEqual(
      [
        'MATCH_OVER',
        'NOT_YOUR_TURN',
        'NOT_SETTLED',
        'STALE_TIME',
        'DEADLINE_PENDING',
        'BAD_TICK',
        'NOTHING_TO_SETTLE',
        'CARD_NOT_IN_HAND',
        'DUPLICATE_CARD',
        'NO_MATCH',
        'COLOR_REQUIRED',
        'COLOR_NOT_ALLOWED',
        'MUST_ANSWER_PENALTY',
        'BAD_CHAIN',
        'NOT_DRAWN_CARD',
        'NOTHING_TO_KEEP',
        'NOT_ONE_CARD',
        'ALREADY_CALLED',
        'NO_SLAM_WINDOW',
        'NOT_A_TWIN',
        'ALREADY_CLAIMED',
        'OWN_PLAY',
        'MOVE_ALREADY_HELD',
        'METER_NOT_FULL',
        'NO_POWER',
        'NO_TARGET',
        'BAD_POWER_ARGS',
        'TWIST_DISABLED',
        'SETTLE_TOO_LATE',
      ].sort(),
    );
  });
});
