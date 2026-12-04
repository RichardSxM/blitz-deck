// Headless simulation with the instant runner (spec 0002, Engine contract details, AC-15).
// This is the reference runner: #5's real runner must send `settle` and `tick` the same way.

import { cardOf, COLORS, needsColor } from './cards';
import { apply } from './apply';
import { CHARACTERS } from './characters';
import { createMatch } from './create';
import { nextDeadline } from './deadline';
import { deriveSeed, nextFloat, randInt, seedRng } from './rng';
import { burnLimit } from './rules/powers/wildfire';
import type {
  CardId,
  EngineEvent,
  LegalPlays,
  MatchState,
  Move,
  MoveIntent,
  Policy,
  PlayerView,
  PlayMove,
  RngState,
  Setup,
} from './types';
import { chainNext, legalPlays, view } from './view';

export interface SimulateOptions {
  /** Time between moves the policy makes. Default 500 ms. */
  stepMs?: number;
  /** Safety stop: throws past this many moves. Default 100000. */
  maxMoves?: number;
  /** Called after every applied move with the new state, so checks need no second replay. */
  onMove?: (state: MatchState, move: Move, events: EngineEvent[]) => void;
}

export interface SimulateResult {
  state: MatchState;
  /** Every move, `settle` and `tick` included: replaying them from the same setup gives `state`. */
  moves: Move[];
  events: EngineEvent[];
}

/**
 * Drives a match to `phase: 'over'`. Each step it settles a waiting turn at the same `at`,
 * or ticks when `nextDeadline` is no later than `now + stepMs`, or asks the policy for one
 * move stamped `now + stepMs`: first each other seat that may call BLITZ! (it may pass with
 * null), then the current seat (which must move). Each seat's policy gets its own RNG
 * stream from `deriveSeed`. Throws if `apply` rejects a policy move (a test failure).
 */
export function simulate(setup: Setup, policy: Policy, opts: SimulateOptions = {}): SimulateResult {
  const stepMs = opts.stepMs ?? 500;
  const maxMoves = opts.maxMoves ?? 100_000;
  const created = createMatch(setup);
  let state = created.state;
  const moves: Move[] = [];
  const events: EngineEvent[] = [...created.events];
  const rngs: RngState[] = state.seats.map((_, seat) => seedRng(deriveSeed(setup.seed, seat)));

  const send = (move: Move): void => {
    const result = apply(state, move);
    if (!result.ok) {
      throw new Error(
        `simulate: apply rejected ${JSON.stringify(move)} with ${result.error} ` +
          `(seed ${setup.seed}, move ${moves.length})`,
      );
    }
    state = result.state;
    moves.push(move);
    events.push(...result.events);
    opts.onMove?.(state, move, result.events);
  };
  const stamp = (intent: MoveIntent, at: number): Move => ({ ...intent, at }) as Move;

  while (state.phase === 'playing') {
    if (moves.length >= maxMoves) {
      throw new Error(`simulate: no result after ${maxMoves} moves (seed ${setup.seed})`);
    }
    if (state.turn.stage === 'awaitingSettle') {
      send({ type: 'settle', at: state.now });
      continue;
    }
    const deadline = nextDeadline(state);
    if (deadline !== null && deadline <= state.now + stepMs) {
      send({ type: 'tick', at: deadline });
      continue;
    }
    // The current seat's move is held for an open slam window (AC-23): wait for the close.
    if (state.heldMove !== null && deadline !== null) {
      send({ type: 'tick', at: deadline });
      continue;
    }
    const at = state.now + stepMs;
    const n = state.seats.length;
    const slamOpen = state.slamWindow?.opensAt != null;
    let acted = false;
    for (let k = 1; k < n && !acted; k++) {
      const seat = (state.current + k) % n;
      const other = state.seats[seat];
      // Cheap pre filter on the full state; the policy still only sees the seat's view.
      // Seats that may call BLITZ! or, during an open window, claim a slam are asked.
      if (!other || (!slamOpen && (other.hand.length !== 1 || other.calledBlitz))) continue;
      const intent = policy(view(state, seat), rngs[seat] as RngState);
      if (intent) {
        send(stamp(intent, at));
        acted = true;
      }
    }
    if (acted) continue;
    const intent = policy(view(state, state.current), rngs[state.current] as RngState);
    if (!intent) {
      // Shot Clock (spec 0010 AC-3): a seat idling on a running clock waits for the next
      // deadline, which is its timeout unless an earlier one comes first.
      if (state.turn.deadline !== null && deadline !== null) {
        send({ type: 'tick', at: deadline });
        continue;
      }
      throw new Error(`simulate: the policy passed on its own turn (seed ${setup.seed})`);
    }
    send(stamp(intent, at));
  }
  return { state, moves, events };
}

function playIntent(v: PlayerView, cards: CardId[], rng: RngState): MoveIntent {
  const intent: Omit<PlayMove, 'at'> = { type: 'play', seat: v.seat, cards };
  const last = cards[cards.length - 1] as CardId;
  if (needsColor(cardOf(last))) intent.color = COLORS[randInt(rng, COLORS.length)];
  if (v.hand.length - cards.length === 1 && nextFloat(rng) < 0.5) intent.blitz = true;
  return intent;
}

/**
 * Grows a chain from `first`: at each step, while `chainNext` offers an extension, it
 * extends with a random one half the time (spec 0007 AC-2). With chains off `chainNext`
 * offers nothing, so no RNG is drawn and classic matches stay as they were.
 */
function randomChain(v: PlayerView, first: CardId, rng: RngState): CardId[] {
  const chain = [first];
  for (;;) {
    const next = chainNext(v, chain);
    if (next.length === 0 || nextFloat(rng) >= 0.5) return chain;
    chain.push(next[randInt(rng, next.length)] as CardId);
  }
}

/**
 * A random fire (spec 0008 AC-7): a uniform target for Freeze and Steal, 1 or 2 uniform
 * burnable cards within the limit for Wildfire, nothing to choose for Shield.
 */
function fireIntent(v: PlayerView, legal: LegalPlays, rng: RngState): MoveIntent {
  const powerId = v.characterId === null ? null : CHARACTERS[v.characterId].powerId;
  if (powerId === 'freeze' || powerId === 'steal') {
    const target = legal.powerTargets[randInt(rng, legal.powerTargets.length)] as number;
    return { type: 'firePower', seat: v.seat, args: { target } };
  }
  if (powerId === 'wildfire') {
    const pool = [...legal.powerCards];
    const most = Math.min(burnLimit(v.hand.length), pool.length);
    const count = 1 + randInt(rng, most);
    const cards: CardId[] = [];
    for (let i = 0; i < count; i++)
      cards.push(pool.splice(randInt(rng, pool.length), 1)[0] as CardId);
    return { type: 'firePower', seat: v.seat, args: { cards } };
  }
  return { type: 'firePower', seat: v.seat };
}

/**
 * A uniformly random legal policy. It arms BLITZ! on half the plays that leave 1 card and
 * calls it late only some of the time, so missed calls get tested too. With chains on it
 * grows chains at random, it fires a full meter's power half the time, and it claims an open
 * slam window's twin half the time. With the Shot Clock on it idles a tenth of its turns.
 */
export const randomPolicy: Policy = (v, rng) => {
  const legal = legalPlays(v);
  // Slam-In (spec 0009 AC-4): a seat holding an open window's twin claims half the time.
  // With Slam-In off `slammable` is always null, so nothing is drawn and Classic is unchanged.
  if (legal.slammable !== null && nextFloat(rng) < 0.5) {
    const blitz = v.hand.length === 2 && nextFloat(rng) < 0.5;
    return { type: 'slam', seat: v.seat, card: legal.slammable, ...(blitz ? { blitz } : {}) };
  }
  const myTurn = v.current === v.seat && v.turn.stage !== 'awaitingSettle' && v.heldMove === null;
  if (legal.canCallBlitz && nextFloat(rng) < 0.35) return { type: 'callBlitz', seat: v.seat };
  if (!myTurn) return null;
  // Shot Clock (spec 0010 AC-3): idle a tenth of turn decisions, so both timeout stages run.
  // With the clock off nothing is drawn, so Classic seeds are unchanged.
  if (v.rules.twists.shotClock && nextFloat(rng) < 0.1) return null;
  if (v.turn.stage === 'drawnDecision') {
    const [drawn] = legal.playable;
    if (drawn !== undefined && nextFloat(rng) < 0.7) return playIntent(v, [drawn], rng);
    return { type: 'keep', seat: v.seat };
  }
  if (legal.canFirePower && nextFloat(rng) < 0.5) return fireIntent(v, legal, rng);
  if (legal.playable.length === 0 || nextFloat(rng) < 0.1) return { type: 'draw', seat: v.seat };
  const card = legal.playable[randInt(rng, legal.playable.length)] as CardId;
  return playIntent(v, randomChain(v, card, rng), rng);
};
