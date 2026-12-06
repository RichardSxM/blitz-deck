import type { CharacterId, PowerId } from './characters';
import type { ErrorCode } from './errors';
export type { CharacterId, ErrorCode, PowerId };

// Engine contract types (spec 0002, Feature design). Everything here is plain JSON:
// no classes, Maps or functions inside state, moves or events (spec 0001, rule 3).

/** Neutral color keys. #4 maps them to the neon palette. */
export type Color = 'a' | 'b' | 'c' | 'd';

/** A card id from the fixed table in `cards.ts` (0 to 105). */
export type CardId = number;

/** A seat index, 0 to `seats - 1`. */
export type Seat = number;

export type NumberFace = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export type ActionFace = 'skip' | 'reverse' | 'draw2';
export type WildFace = 'wild' | 'wild4' | 'bomb';
export type Face = NumberFace | ActionFace | WildFace;

export interface Card {
  readonly id: CardId;
  /** null for Wild, Wild +4 and Bomb. */
  readonly color: Color | null;
  readonly face: Face;
  /** Ranking points: numbers at face value, colored actions 10, Wild, Wild +4 and Bomb 20. */
  readonly points: number;
}

/** sfc32 state: four u32 words. */
export type RngState = [number, number, number, number];

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

// ---------------------------------------------------------------------------
// Rules

export interface Twists {
  /** #8: combo chains (AC-19). */
  chains: boolean;
  /** #8: Blitz Meter and powers (AC-20). */
  meter: boolean;
  /** #10: Slam-In (AC-22, AC-23). */
  slamIn: boolean;
  /** #11: Shot Clock (AC-21). */
  shotClock: boolean;
  /** #12: Hot Potato Bomb (AC-24). */
  bomb: boolean;
}

export type TwistKey = keyof Twists;

export interface Ruleset {
  seats: 2 | 3 | 4;
  handSize: number;
  twists: Twists;
  turnMs: number;
  drawDecisionMs: number;
  slamWindowMs: number;
  blitzCallMs: number;
  blitzPenalty: number;
  fuseMinMs: number;
  fuseMaxMs: number;
  meterMax: number;
  matchCapMs: number;
  turnCap: number;
  maxSettleMs: number;
}

export type Preset = 'classic' | 'blitz';

export type RulesOverrides = Partial<Omit<Ruleset, 'twists'>> & { twists?: Partial<Twists> };

// ---------------------------------------------------------------------------
// State

export type TurnStage = 'awaitingSettle' | 'choose' | 'drawnDecision';

export interface TurnState {
  stage: TurnStage;
  /** The stage `settle` moves to. */
  after: 'choose' | 'drawnDecision';
  drawnCard: CardId | null;
  /** null while waiting for `settle`, and always null with the shot clock off. */
  deadline: number | null;
}

export interface SeatStats {
  cardsPlayed: number;
  chains: number;
  longestChain: number;
  slams: number;
  stacksPassed: number;
  bombBlasts: number;
  blitzMisses: number;
  timeouts: number;
  powersFired: number;
}

export interface SeatState {
  hand: CardId[];
  meter: number;
  characterId: CharacterId | null;
  /** True only while the hand holds exactly 1 card and BLITZ! was called. */
  calledBlitz: boolean;
  /** Hit by Freeze (#9): the next turn that would begin for this seat is skipped. */
  frozen: boolean;
  /** Shield (#9): own turn ends left before it expires. 0 means no shield. Never in a view. */
  shield: 0 | 1 | 2;
  stats: SeatStats;
}

export interface SlamClaim {
  seat: Seat;
  card: CardId;
  at: number;
  /** The claim armed BLITZ! (AC-9): it counts if the winning slam leaves exactly 1 card. */
  blitz?: true;
}

export interface SlamWindow {
  target: CardId;
  playedBy: Seat;
  opensAt: number | null;
  closesAt: number | null;
  claims: SlamClaim[];
}

export interface BlitzWindow {
  seat: Seat;
  /** Set at `settle` to `settle.at + blitzCallMs`. */
  deadline: number | null;
}

export interface BombState {
  holder: Seat;
  fuseMs: number;
  explodesAt: number | null;
}

export interface Placing {
  seat: Seat;
  place: number;
  cardsLeft: number;
  handPoints: number;
}

export interface MatchState {
  engineVersion: number;
  rules: Ruleset;
  seed: number;
  rng: RngState;
  /** Active match time (ms) of the last applied move. Never decreases. */
  now: number;
  phase: 'playing' | 'over';
  seats: SeatState[];
  /** Top is the last element. */
  drawPile: CardId[];
  /** Top is the last element. Never empty after setup. */
  discard: CardId[];
  activeColor: Color;
  current: Seat;
  direction: 1 | -1;
  turn: TurnState;
  /** The stack aimed at `current`. */
  penalty: { amount: number } | null;
  slamWindow: SlamWindow | null;
  heldMove: Move | null;
  blitzWindows: BlitzWindow[];
  bomb: BombState | null;
  /** Turns started, for the stall guard. */
  turnCount: number;
  result: Placing[] | null;
}

/**
 * An exact table for the tutorial and repros (spec 0013 AC-1). Every other deck card is
 * shuffled with the seed and goes under `drawTop`.
 */
export interface Deal {
  /** Exactly one per seat, each 1 to 20 cards. */
  hands: CardId[][];
  /** The discard's only card. Must be a number card. */
  start: CardId;
  /** Drawn first to last, before the shuffled rest. May be empty. */
  drawTop: CardId[];
  first: Seat;
  /** One per seat. Needs the meter twist; full only at a seat with a character. */
  meters?: number[];
}

export interface Setup {
  /** u32 seed. The runner draws it at match start; tests pass fixed seeds. */
  seed: number;
  rules: Ruleset;
  /** One entry per seat (#9). null or omitted means no character. Needs the meter twist. */
  characters?: (CharacterId | null)[];
  /** An exact deal (spec 0013 AC-1). Real matches never set it. */
  deal?: Deal;
}

// ---------------------------------------------------------------------------
// Moves (every move carries `at`, active match time in ms)

export interface PlayMove {
  type: 'play';
  seat: Seat;
  cards: CardId[];
  color?: Color;
  blitz?: boolean;
  at: number;
}
export interface DrawMove {
  type: 'draw';
  seat: Seat;
  at: number;
}
export interface KeepMove {
  type: 'keep';
  seat: Seat;
  at: number;
}
export interface CallBlitzMove {
  type: 'callBlitz';
  seat: Seat;
  at: number;
}
export interface SlamMove {
  type: 'slam';
  seat: Seat;
  card: CardId;
  blitz?: boolean;
  at: number;
}
/** Freeze and Steal take a target, Wildfire takes the cards to burn, Shield takes none. */
export type PowerArgs = { target: Seat } | { cards: CardId[] };

export interface FirePowerMove {
  type: 'firePower';
  seat: Seat;
  args?: PowerArgs;
  at: number;
}
export interface SettleMove {
  type: 'settle';
  at: number;
}
export interface TickMove {
  type: 'tick';
  at: number;
}

export type Move =
  PlayMove | DrawMove | KeepMove | CallBlitzMove | SlamMove | FirePowerMove | SettleMove | TickMove;

/** Moves a seat sends (the runner alone sends `settle` and `tick`). */
export type SeatMove = Exclude<Move, SettleMove | TickMove>;

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** A seat move before the runner stamps its `at`. Policies return these. */
export type MoveIntent = DistributiveOmit<SeatMove, 'at'>;

// ---------------------------------------------------------------------------
// Results and errors

export type ApplyResult =
  | { ok: true; state: MatchState; events: EngineEvent[] }
  /** `state` is the input state object, untouched. */
  | { ok: false; error: ErrorCode; state: MatchState };

// ---------------------------------------------------------------------------
// Events (each `{ type, at, ...payload }`, in order)

export type MatchEndReason = 'out' | 'matchCap' | 'turnCap';
export type DrawReason = 'draw' | 'penalty' | 'blitzPenalty' | 'bomb' | 'power' | 'timeout';

export type EngineEvent =
  | { type: 'matchCreated'; at: number; seats: number; seed: number; engineVersion: number }
  /** Hand sizes only: card ids reach each seat through its own view. */
  | { type: 'dealt'; at: number; handCounts: number[] }
  | { type: 'startCardFlipped'; at: number; card: CardId; returned: number }
  | { type: 'turnStarted'; at: number; seat: Seat; turnCount: number }
  | { type: 'cardsPlayed'; at: number; seat: Seat; cards: CardId[] }
  | { type: 'colorChosen'; at: number; seat: Seat; color: Color }
  /** `reason` absent means a Block skip; `'freeze'` is a frozen seat's skipped turn (#9). */
  | { type: 'turnSkipped'; at: number; seat: Seat; reason?: 'freeze' }
  | { type: 'directionReversed'; at: number; direction: 1 | -1 }
  | { type: 'penaltyStacked'; at: number; seat: Seat; amount: number; target: Seat }
  | { type: 'penaltyTaken'; at: number; seat: Seat; amount: number; drawn: number }
  /** The card id is private to `seat`: the runner strips it for everyone else. */
  | { type: 'cardDrawn'; at: number; seat: Seat; card: CardId; reason: DrawReason }
  | { type: 'drawSkipped'; at: number; seat: Seat; missing: number }
  | { type: 'pileReshuffled'; at: number; count: number }
  | { type: 'blitzCalled'; at: number; seat: Seat }
  | { type: 'blitzMissed'; at: number; seat: Seat; penalty: number }
  | { type: 'timeout'; at: number; seat: Seat; stage: 'choose' | 'drawnDecision' }
  | { type: 'slamWindowOpened'; at: number; target: CardId; opensAt: number; closesAt: number }
  | { type: 'slamWon'; at: number; seat: Seat; card: CardId }
  | { type: 'slamWindowClosed'; at: number; winner: Seat | null }
  | { type: 'moveHeld'; at: number; seat: Seat }
  | { type: 'heldMoveRejected'; at: number; seat: Seat }
  | { type: 'meterChanged'; at: number; seat: Seat; meter: number }
  | { type: 'powerArmed'; at: number; seat: Seat }
  | {
      type: 'powerFired';
      at: number;
      seat: Seat;
      characterId: CharacterId;
      powerId: PowerId;
      target?: Seat;
      /** Wildfire's burned cards. Public, and their only record. */
      cards?: CardId[];
    }
  | { type: 'frozen'; at: number; seat: Seat; by: Seat }
  | { type: 'shieldUp'; at: number; seat: Seat }
  | { type: 'shieldDown'; at: number; seat: Seat; reason: 'bounced' | 'expired' }
  | { type: 'penaltyBounced'; at: number; from: Seat; to: Seat; amount: number }
  | { type: 'bombLit'; at: number; holder: Seat; fuseMs: number }
  | { type: 'bombPassed'; at: number; from: Seat; to: Seat }
  | { type: 'bombExploded'; at: number; holder: Seat }
  | {
      type: 'matchOver';
      at: number;
      reason: MatchEndReason;
      result: Placing[];
      stats: SeatStats[];
    };

export type EngineEventType = EngineEvent['type'];

// ---------------------------------------------------------------------------
// Read side

export interface SeatView {
  handCount: number;
  meter: number;
  powerArmed: boolean;
  calledBlitz: boolean;
  characterId: CharacterId | null;
  frozen: boolean;
  shielded: boolean;
}

export interface PlayerView {
  seat: Seat;
  now: number;
  phase: 'playing' | 'over';
  rules: Ruleset;
  hand: CardId[];
  /** Own drawn card while deciding, else null. */
  drawnCard: CardId | null;
  calledBlitz: boolean;
  characterId: CharacterId | null;
  meter: number;
  frozen: boolean;
  shielded: boolean;
  seats: SeatView[];
  topCard: CardId;
  activeColor: Color;
  drawCount: number;
  discardCount: number;
  current: Seat;
  direction: 1 | -1;
  turn: { stage: TurnStage; deadline: number | null };
  penalty: { amount: number } | null;
  slamWindow: {
    target: CardId;
    playedBy: Seat;
    opensAt: number | null;
    closesAt: number | null;
    /** Only this seat's own claim. */
    myClaim: SlamClaim | null;
  } | null;
  /** Only when it is this seat's. */
  heldMove: Move | null;
  blitzDeadlines: BlitzWindow[];
  /** Public to every seat: the fuse is meant to be seen (spec 0011 AC-1). */
  bomb: { holder: Seat; fuseMs: number; explodesAt: number | null } | null;
  result: Placing[] | null;
}

export interface LegalPlays {
  playable: CardId[];
  canDraw: boolean;
  canKeep: boolean;
  canCallBlitz: boolean;
  slammable: CardId | null;
  canFirePower: boolean;
  /** Seats Freeze or Steal may hit (#9). Empty unless the power could otherwise fire. */
  powerTargets: Seat[];
  /** Cards Wildfire may burn (#9). Empty unless the power could otherwise fire. */
  powerCards: CardId[];
  /** Why a full meter cannot fire: set exactly when every `canFirePower` condition but the power's own holds. */
  fireBlock: FireBlock | null;
}

export type FireBlock = 'noTarget' | 'noCards' | 'shielded';

export type Policy = (view: PlayerView, rng: RngState) => MoveIntent | null;
