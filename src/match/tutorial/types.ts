// Tutorial content types (spec 0013, Data model sketch and AC-5). Drill content is code, so a
// goal may carry a predicate; the parts the runner sees (`DrillSetup`) stay plain JSON.

import type { BotId } from '@/bots/types';
import type { CardId, CharacterId, Color, EngineEventType, PowerArgs, Seat } from '@/engine';

import type { FilteredEvent } from '../events';
import type { DrillSetup } from '../runner';
import type { DrillId } from './constants';

/** One event a goal or fail waits for, matched against each event of a batch in order. */
export interface GoalMatch {
  type: EngineEventType;
  /** A pure predicate over that event. */
  where?: (e: FilteredEvent) => boolean;
}

export type GoalInput = 'blitz' | 'card' | 'draw' | 'slam';

/** Passes when the gate forwards this input, or any one of a list (a card tap or its Slam). */
export type InputGoal = { input: GoalInput | readonly GoalInput[] };

/** `'next'` is a tap on the bubble's Next. An input goal passes when the gate forwards it. */
export type Goal = 'next' | InputGoal | GoalMatch;

/** The inputs the gate lets through for a step (spec 0013 AC-6). Absent means blocked. */
export interface Allow {
  cards?: CardId[];
  /** Compared as a set. */
  chain?: CardId[];
  colors?: Color[];
  cancel?: true;
  draw?: true;
  keep?: true;
  /** The accessibility Slam action. */
  slam?: true;
  blitz?: true;
  /** The aimed seat, or null for a power with no target. */
  fire?: { target: Seat | null };
}

/** A human input that performs a step, for the headless suite only (spec 0013 AC-19). */
export type StepInput =
  | { tap: CardId }
  | { chain: CardId[] }
  | { draw: true }
  | { keep: true }
  | { color: Color }
  | { blitz: true }
  | { slam: true }
  | { fire: PowerArgs | null }
  | { next: true }
  /** Waits until this event arrives, then goes on (a tap timed to the table, like a slam). */
  | { after: EngineEventType };

/** A spotlight key (spec 0013 AC-8), such as `hand-card:12` or `blitz-button`. */
export type SpotlightKey = string;

export interface Step {
  id: string;
  /** The coach line (12 words or fewer), or null for a watch step that keeps the last line. */
  line: string | null;
  target: SpotlightKey | null;
  /** Where the spotlight moves while you aim a power, so the bubble clears the rival. */
  aimTarget?: SpotlightKey;
  allow: Allow;
  goal: Goal;
  /** Holds the runner while this step is current; released by Next or the first passing input. */
  hold: boolean;
  /** The inputs that perform the step, in order. Empty for watch steps. */
  do: StepInput[];
  /** The line for a blocked input; defaults to `DEFAULT_NUDGE`. */
  nudge?: string;
  /**
   * With a screen reader on, the runner holds when this event arrives while the step is
   * current, and the step's first passing input releases it, so no timed tap is ever needed
   * (spec 0013 AC-16: the real speed slam stays held).
   */
  screenReaderHoldOn?: EngineEventType;
}

export interface Scene {
  setup: DrillSetup;
  seats: 2 | 3 | 4;
  /** Index 0 = seat 1. */
  lineup: BotId[];
  characters: (CharacterId | null)[];
  seed: number;
  steps: Step[];
  /** Timed scenes: any of these events shows `line`, then the scene restarts (AC-7). */
  fail?: { events: GoalMatch[]; line: string };
}

export interface Drill {
  id: DrillId;
  name: string;
  scenes: Scene[];
}
