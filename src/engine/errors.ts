// Typed error codes `apply` returns for a rejected move (spec 0002, API surface).

export const ERROR_CODES = [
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
  'TWIST_DISABLED',
  'SETTLE_TOO_LATE',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];
