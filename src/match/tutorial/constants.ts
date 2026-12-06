// Tutorial constants (spec 0013). Plain values only: the progress store imports these, so this
// file must never import a store.

import type { Difficulty } from '@/bots/types';

import type { MatchMode } from '../params';

/** Every drill, in play order (spec 0013 AC-4). */
export const DRILL_IDS = ['basics', 'chains', 'slam', 'clock', 'bomb'] as const;
export type DrillId = (typeof DRILL_IDS)[number];

export function isDrillId(value: unknown): value is DrillId {
  return typeof value === 'string' && (DRILL_IDS as readonly string[]).includes(value);
}

/** The drill after `id`, or null after the last one. */
export function drillAfter(id: DrillId): DrillId | null {
  return DRILL_IDS[DRILL_IDS.indexOf(id) + 1] ?? null;
}

/**
 * Bump when drill content changes so much that a saved `nextDrill` no longer makes sense: an
 * `inProgress` record from any other version restarts at `basics` (spec 0013 AC-10).
 */
export const TUTORIAL_SCRIPT_VERSION = 1;

/** The real match a first run ends in (spec 0013 AC-12). */
export const FIRST_MATCH: { rivals: 2; mode: MatchMode; difficulty: Difficulty } = {
  rivals: 2,
  mode: 'blitz',
  difficulty: 'easy',
};

/** Every scripted bot's think time in a drill (spec 0013, Calls made). */
export const DRILL_THINK_MS = 700;

/** How long a fail line shows before the scene restarts (spec 0013 AC-7). */
export const FAIL_RESTART_MS = 1500;

/** The nudge when a blocked input is tried and the step names none (spec 0013 AC-6). */
export const DEFAULT_NUDGE = 'Not that one. Try the glowing one.';

/** The drill done card's line (spec 0013, Line table). */
export const drillDoneLine = (next: string): string => `Nice! Next up: ${next}.`;
export const LAST_DRILL_DONE_LINE = "You're ready. Let's play for real!";
