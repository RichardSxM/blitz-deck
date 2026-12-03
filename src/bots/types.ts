// Bot types (spec 0005, Data model sketch). Plain JSON, like the engine's.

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
  /** Base think time range in ms, both ends included. */
  thinkMs: readonly [number, number];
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
}
