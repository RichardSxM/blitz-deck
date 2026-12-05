// Bot types (spec 0005, Data model sketch). Plain JSON, like the engine's.

import type { CharacterId, MoveIntent, PlayerView, RngState } from '../engine';

/**
 * An engine `Policy` that may also take the move's planned time (spec 0011 AC-4): `view.now`
 * plus the think delay already rolled for this decision. Without it, `view.now`.
 */
export type BotPolicy = (view: PlayerView, rng: RngState, moveAt?: number) => MoveIntent | null;

export type BotId = 'volt' | 'nova' | 'pixel';
export type Personality = 'aggressive' | 'cautious' | 'chaotic';
export type Difficulty = 'easy' | 'normal' | 'hard';
export type Awareness = 'none' | 'next' | 'all';

export interface BotProfile {
  id: BotId;
  name: string;
  /** Fixed per id: Volt is always aggressive, Nova cautious, Pixel chaotic. */
  personality: Personality;
  /** The style tag under the name on the chip ("Aggro", "Careful", "Chaos"). */
  tag: string;
  /** Spec 0008 AC-8: the character this bot takes in Blitz when it is still free. */
  favorite: CharacterId | null;
}

/** A personality's style. Never changes with difficulty (AC-8). */
export interface StyleWeights {
  /** Skip, Flip, +2 and Wild +4. */
  attack: number;
  number: number;
  /** Plain Wild only. */
  wild: number;
  /** Hand size at or below which `wild` flips to +1; null means never. */
  wildUntil: number | null;
  /** The resulting color differs from the active color. */
  colorChange: number;
  /** Times the other hand cards of the resulting color. */
  shed: number;
  /** Drawing while holding a playable card. */
  draw: number;
  /** Answering a stack aimed at you. */
  answer: number;
  /** Times one `nextFloat` per candidate. 0 means no noise draws at all. */
  noise: number;
  keepDrawn: number;
  /** Which drawn cards roll `keepDrawn`: action and Wild cards, any card, or none. */
  keepDrawnKinds: 'actions' | 'any' | 'none';
  wildColor: 'mostHeld' | 'random';
  /** Spec 0007 AC-19: per card a chain adds beyond its first (times n − 1). */
  chainCard: number;
  /** Spec 0007 AC-19: a chain made only of number cards (run or number set). */
  numberChain: number;
  /** Spec 0007 AC-19: per card in a set of colored actions (times n). */
  actionSet: number;
  /** Spec 0007 AC-19: a chain that empties the hand. Chain candidates only. */
  goOut: number;
  /** Base think time range in ms, both ends included. */
  thinkMs: readonly [number, number];
  /** Spec 0008 AC-20: the best fire candidate fires when it scores at least this. */
  fireAt: number;
  /** Freeze: times `max(0, 8 − target hand count)`. */
  freezeThreat: number;
  /** Freeze: the target is the next seat in the current direction. */
  freezeNext: number;
  /** Steal: times the target's meter cells. */
  stealPerCell: number;
  /** Steal: the target's meter is full. */
  stealArmed: number;
  /** Wildfire: times the cards burned. */
  burnPerCard: number;
  /** Wildfire: times the burned cards' points. */
  burnPoints: number;
  /** Shield: times the stack aimed at this bot. */
  shieldStack: number;
  /** Shield, no stack: times the rivals with meter ≥ 3 holding Freeze or Steal. */
  shieldThreat: number;
  /** Spec 0009 AC-9: the slam reaction is multiplied by a uniform float in this range. */
  slamPace: readonly [number, number];
}

/** A difficulty's skill (AC-8). */
export interface SkillDials {
  /** Chance a decision ignores scoring and picks a uniform random legal candidate. */
  slip: number;
  /** Chance a play from a 2 card hand is sent without `blitz: true`. */
  blitzMiss: number;
  /** Chance an unarmed bot calls BLITZ! late. */
  lateCall: number;
  awareness: Awareness;
  /** Spec 0007 AC-18: the longest chain candidate listed; null means no cap. */
  chainCap: 2 | 3 | null;
  /** Spec 0008 AC-19: `random` keeps the fire or hold decision but aims at random. */
  powerAim: 'random' | 'best';
  /** Spec 0009 AC-9: chance the bot notices it holds the twin when a slam window opens. */
  slamNotice: number;
  /** Spec 0009 AC-9: base slam reaction in ms, both ends included. */
  slamReactMs: readonly [number, number];
}
