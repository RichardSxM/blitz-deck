// The arena (spec 0005, API surface): a pure, engine only driver for the proof suites. Unlike
// `simulate`, each seat has its own policy, think time and late call, and it runs the match
// runner's scheduling algorithm, so its numbers carry over to the app:
// - a move settles at `at + budget` (or `now`, if later), like the runner's `scheduleSettle`;
// - the next runner move is the earliest of the pending settle and the bot queue head, a settle
//   first at equal times, the queue sorted by `at`, then `late` before `turn`, then seat;
// - due ticks run right before each move;
// - at each settle: late call rolls for each seat whose window that settle opened, in seat
//   order, then the turn decision, then its think time, all from the seat's own stream;
// - a late call is checked right before it applies and dropped when stale.
// Spec 0009 adds Slam-In (AC-8, AC-10): the slam roll at a settle that opened a window (before
// the late calls), the `slam` queue kind (`late`, `slam`, `turn` at equal `at`), the staleness
// drops for `slam` and `turn` entries, and ticks as runner moves in their own right (a tick that
// closes a window can leave the turn waiting for a settle). The next runner move is the earliest
// of the next tick, the pending settle and the queue head, in that order at equal times.
// A parity test drives one match through both this and the runner and compares the moves.
// Spec 0007 adds `twists` (Blitz tables) and the chain style counters (AC-21). Spec 0008 adds
// `characters`, the settle after a `firePower`, and the fire counter (AC-22).

import {
  apply,
  cardOf,
  createMatch,
  deriveSeed,
  legalPlays,
  nextDeadline,
  resolveRules,
  seedRng,
  slamTwin,
  view,
} from '../engine';
import type {
  CharacterId,
  EngineEvent,
  MatchState,
  Move,
  PlayerView,
  RngState,
  Seat,
  SeatMove,
  Twists,
} from '../engine';
import { candidates, isActionSet, isAnyWild, isAttack, isNumberChain, planTurn } from './policy';
import { entryBefore, slamEntryStale, turnEntryStale, type BotEntryKind } from './queue';
import type { BotPolicy, SkillDials } from './types';

/** Style counters for one seat (AC-12), counted from its view before each move and the move. */
export interface SeatStyleStats {
  /** `choose` decisions with no penalty while `playable` held an attack. */
  attackChances: number;
  /** Of those, the ones that played an attack. */
  attackPlays: number;
  /** Every Wild and Wild +4 play. */
  wildPlays: number;
  /** Of those, the ones made from a hand of 2 or fewer cards. */
  lateWilds: number;
  /** Every `play` move. */
  plays: number;
  /** Of those, the ones whose resulting color differs from the active color before the move. */
  colorSwaps: number;
  /** Spec 0007 AC-21: `choose` decisions where an action set was among the seat's candidates. */
  actionSetCandidates: number;
  /** Of those, the ones that played an action set. */
  actionSetPlays: number;
  /** Plays of 2 or more cards. */
  chainPlays: number;
  /** Of those, the ones made only of number cards. */
  numberChainPlays: number;
  /** Cards played across all chain plays. */
  chainCards: number;
  /** Spec 0008 AC-22: `firePower` moves. */
  fires: number;
}

export interface ArenaOptions {
  seed: number;
  seats: 2 | 3 | 4;
  /** One per seat. */
  seatPolicies: readonly BotPolicy[];
  /** Think time for a seat's turn move, drawn right after its decision (first with the bomb). */
  think: (seat: Seat, view: PlayerView, rng: RngState) => number;
  /** A late BLITZ! delay after the settle that opened the seat's window, or null for none. */
  lateCall: (seat: Seat, rng: RngState) => number | null;
  /** The settle budget after a move: a number of ms, or computed from the move's events. Default 400. */
  budgetMs?: number | ((events: readonly EngineEvent[]) => number);
  /** Safety stop. Default 100000 moves. */
  maxMoves?: number;
  /** Twists switched on (spec 0007 AC-21 pins `{ chains: true, meter: true }`). Default none. */
  twists?: Partial<Twists>;
  /**
   * One per seat: the chain cap its candidates use, for the `actionSetCandidates` counter.
   * Without it, that counter (and `actionSetPlays`) stays 0.
   */
  seatSkills?: readonly Pick<SkillDials, 'chainCap'>[];
  /** Spec 0008: one per seat, needs the meter twist. Default every seat null. */
  characters?: readonly (CharacterId | null)[];
  /**
   * Spec 0009 AC-8: a seat's slam delay after `opensAt`, or null for none. Asked only of the seat
   * holding the twin, at the settle that opened a window. Default: no seat slams.
   */
  slam?: (seat: Seat, view: PlayerView, rng: RngState) => number | null;
}

export interface ArenaResult {
  state: MatchState;
  /** Every applied move, `settle` and `tick` included. */
  moves: Move[];
  events: EngineEvent[];
  /** Index = seat. */
  stats: SeatStyleStats[];
}

interface Entry {
  kind: BotEntryKind;
  move: SeatMove;
  /** A `turn` entry's `state.turnCount` when it was decided. */
  turn?: number;
}

export function emptyStats(): SeatStyleStats {
  return {
    attackChances: 0,
    attackPlays: 0,
    wildPlays: 0,
    lateWilds: 0,
    plays: 0,
    colorSwaps: 0,
    actionSetCandidates: 0,
    actionSetPlays: 0,
    chainPlays: 0,
    numberChainPlays: 0,
    chainCards: 0,
    fires: 0,
  };
}

function countChains(
  stats: SeatStyleStats,
  v: PlayerView,
  move: SeatMove,
  skill: Pick<SkillDials, 'chainCap'> | undefined,
): void {
  if (move.type === 'firePower') return;
  const cards = move.type === 'play' ? move.cards : [];
  if (skill && v.turn.stage === 'choose') {
    const list = candidates(v, skill);
    if (list.some((c) => c.kind === 'chain' && isActionSet(c.cards))) {
      stats.actionSetCandidates += 1;
      if (isActionSet(cards)) stats.actionSetPlays += 1;
    }
  }
  if (cards.length < 2) return;
  stats.chainPlays += 1;
  stats.chainCards += cards.length;
  if (isNumberChain(cards)) stats.numberChainPlays += 1;
}

function count(stats: SeatStyleStats, v: PlayerView, move: SeatMove): void {
  // A fire keeps the turn: its \`choose\` is counted once, at the move that follows it.
  if (move.type === 'firePower') {
    stats.fires += 1;
    return;
  }
  const played = move.type === 'play' ? cardOf(move.cards[0] as number) : null;
  if (v.turn.stage === 'choose' && v.penalty === null) {
    const playable = legalPlays(v).playable;
    if (playable.some((id) => isAttack(cardOf(id)))) {
      stats.attackChances += 1;
      if (played && isAttack(played)) stats.attackPlays += 1;
    }
  }
  if (!played || move.type !== 'play') return;
  stats.plays += 1;
  if (isAnyWild(played)) {
    stats.wildPlays += 1;
    if (v.hand.length <= 2) stats.lateWilds += 1;
  }
  // The last card sets the color (the first, for a single card).
  const result = move.color ?? cardOf(move.cards[move.cards.length - 1] as number).color;
  if (result !== v.activeColor) stats.colorSwaps += 1;
}

/**
 * Plays one match to `over`. Throws on a rejected turn move or settle, or a Shot Clock timeout
 * (a test failure).
 */
export function playArena(o: ArenaOptions): ArenaResult {
  if (o.seatPolicies.length !== o.seats) {
    throw new RangeError(`playArena: ${o.seatPolicies.length} policies for ${o.seats} seats`);
  }
  const budget = o.budgetMs ?? 400;
  const budgetOf = (events: readonly EngineEvent[]): number =>
    typeof budget === 'number' ? budget : budget(events);
  const maxMoves = o.maxMoves ?? 100_000;

  const rules = resolveRules('classic', { seats: o.seats, ...(o.twists && { twists: o.twists }) });
  const created = createMatch({
    seed: o.seed,
    rules,
    ...(o.characters && { characters: [...o.characters] }),
  });
  let state = created.state;
  const moves: Move[] = [];
  const events: EngineEvent[] = [...created.events];
  const rngs: RngState[] = state.seats.map((_, seat) => seedRng(deriveSeed(o.seed, seat)));
  const stats = state.seats.map(emptyStats);
  let settleAt: number | null = 0 + budgetOf(created.events);
  const queue: Entry[] = [];
  /** The events of the last applied move, for its settle budget. */
  let lastEvents: EngineEvent[] = [];

  const fail = (what: string): never => {
    throw new Error(`playArena: ${what} (seed ${o.seed}, move ${moves.length})`);
  };

  /** Applies a move; returns false (and changes nothing) when the engine rejects it. */
  const send = (move: Move): boolean => {
    if (moves.length >= maxMoves) fail(`no result after ${maxMoves} moves`);
    const result = apply(state, move);
    if (!result.ok) return false;
    state = result.state;
    moves.push(move);
    events.push(...result.events);
    lastEvents = result.events;
    return true;
  };

  /** A tick; one that leaves the turn waiting (a slam won, a held move ran) gets a settle. */
  const runTick = (deadline: number): void => {
    if (!send({ type: 'tick', at: deadline })) fail(`tick at ${deadline} rejected`);
    // Spec 0010 AC-4: bots always act inside the Shot Clock, so a timeout is a harness failure.
    const timedOut = lastEvents.find((e) => e.type === 'timeout');
    if (timedOut) fail(`seat ${timedOut.seat} timed out (${timedOut.stage})`);
    if (settleAt === null && state.phase === 'playing' && state.turn.stage === 'awaitingSettle') {
      settleAt = Math.max(state.now, deadline + budgetOf(lastEvents));
    }
  };

  const pumpTicks = (until: number): void => {
    for (;;) {
      if (state.phase !== 'playing') return;
      const deadline = nextDeadline(state);
      if (deadline === null || deadline > until) return;
      runTick(deadline);
    }
  };

  const enqueue = (entry: Entry): void => {
    const i = queue.findIndex((e) => entryBefore(entry, e));
    if (i < 0) queue.push(entry);
    else queue.splice(i, 0, entry);
  };

  /** The slam roll at the settle that opened a window: returns the seat that will slam. */
  const rollSlam = (opensAt: number): Seat | null => {
    if (!o.slam) return null;
    for (let seat = 0; seat < state.seats.length; seat++) {
      const v = view(state, seat);
      const card = slamTwin(v);
      if (card === null) continue;
      const delay = o.slam(seat, v, rngs[seat] as RngState);
      if (delay === null) return null;
      enqueue({ kind: 'slam', move: { type: 'slam', seat, card, at: opensAt + delay } });
      return seat;
    }
    return null;
  };

  const afterSettle = (at: number): void => {
    if (state.phase !== 'playing') return;
    const slammer = state.slamWindow?.opensAt === at ? rollSlam(at) : null;
    const opened = at + state.rules.blitzCallMs;
    for (let seat = 0; seat < state.seats.length; seat++) {
      if (!state.blitzWindows.some((w) => w.seat === seat && w.deadline === opened)) continue;
      if (state.seats[seat]?.calledBlitz) continue;
      if (queue.some((e) => e.kind === 'late' && e.move.seat === seat)) continue;
      const delay = o.lateCall(seat, rngs[seat] as RngState);
      if (delay === null) continue;
      enqueue({ kind: 'late', move: { type: 'callBlitz', seat, at: at + delay } });
    }
    const seat = state.current;
    const stage = state.turn.stage;
    if (stage !== 'choose' && stage !== 'drawnDecision') return;
    // A current seat that will slam makes no turn decision: its slam takes the turn.
    if (seat === slammer) return;
    const rng = rngs[seat] as RngState;
    const v = view(state, seat);
    const think = (pv: PlayerView, r: RngState) => o.think(seat, pv, r);
    const plan = planTurn(o.seatPolicies[seat] as BotPolicy, think, v, rng);
    if (!plan) return fail(`seat ${seat} passed on its own turn`);
    const move = { ...plan.intent, at: at + plan.thinkMs } as SeatMove;
    count(stats[seat] as SeatStyleStats, v, move);
    countChains(stats[seat] as SeatStyleStats, v, move, o.seatSkills?.[seat]);
    enqueue({ kind: 'turn', move, turn: state.turnCount });
  };

  const runSettle = (target: number): void => {
    const at = Math.max(state.now, target);
    pumpTicks(at);
    if (state.phase !== 'playing') return;
    if (!send({ type: 'settle', at })) fail(`settle at ${at} rejected`);
    afterSettle(at);
  };

  const runEntry = (entry: Entry): void => {
    const move = entry.move;
    pumpTicks(move.at);
    if (state.phase !== 'playing') return;
    if (entry.kind === 'late') {
      const open = state.blitzWindows.some(
        (w) => w.seat === move.seat && w.deadline !== null && w.deadline > move.at,
      );
      if (!open || !legalPlays(view(state, move.seat)).canCallBlitz) return;
    }
    // Spec 0009 AC-8: a stale entry is dropped silently, never rolled again.
    if (entry.kind === 'turn' && turnEntryStale(state, move, entry.turn ?? -1)) return;
    if (entry.kind === 'slam' && slamEntryStale(state, move)) return;
    if (!send(move)) fail(`${entry.kind} move ${JSON.stringify(move)} rejected`);
    const settles = ['play', 'draw', 'keep', 'firePower'];
    if (settles.includes(move.type)) {
      if (state.phase === 'playing' && state.turn.stage === 'awaitingSettle') {
        settleAt = Math.max(state.now, move.at + budgetOf(lastEvents));
      }
    }
  };

  while (state.phase === 'playing') {
    const settle = settleAt ?? Infinity;
    const head = queue[0];
    const bot = head ? head.move.at : Infinity;
    const tick = nextDeadline(state) ?? Infinity;
    if (settle === Infinity && bot === Infinity) {
      if (tick === Infinity) fail('nothing scheduled');
      runTick(tick);
    } else if (tick <= settle && tick <= bot) {
      runTick(tick);
    } else if (settle <= bot) {
      settleAt = null;
      runSettle(settle);
    } else {
      queue.shift();
      runEntry(head as Entry);
    }
  }
  return { state, moves, events, stats };
}
