// The match runner (spec 0004, Decision and API surface): the imperative shell that owns the
// engine state, the active match clock and every timer. It publishes seat 0's view to the
// match store and pushes filtered event batches to the timeline, sending `settle` when each
// batch's presentation budget elapses. Truth lives only here (Key invariants).

import { botThinkMs, lateCallDelay, makeBotPolicy } from '@/bots/policy';
import { botProfile, drawLineup, isBotId, isDifficulty } from '@/bots/roster';
import type { BotId, Difficulty } from '@/bots/types';
import {
  apply,
  builtTwists,
  cardOf,
  createMatch,
  deriveSeed,
  ENGINE_VERSION,
  legalPlays,
  nextDeadline,
  resolveRules,
  seedRng,
  view,
} from '@/engine';
import type {
  ApplyResult,
  CardId,
  Color,
  EngineEvent,
  LegalPlays,
  MatchState,
  Move,
  MoveIntent,
  PlayMove,
  Policy,
  PowerArgs,
  RngState,
  SeatMove,
  CharacterId,
} from '@/engine';
import {
  initialMatchState,
  type MatchOverlay,
  type MatchStatus,
  type MatchStoreApi,
  type ResultSummary,
  type SeatMeta,
} from '@/stores/matchStore';

import { batchDurations, INPUT_GRACE_MS, RESULT_DELAY_MS, sumDurations } from './budget';
import { blitzLit } from './blitzRule';
import { buildChainMap } from './chainMap';
import { resolveCharacters } from './characters';
import { filterEvents, type EventBatch } from './events';
import { isCharacterPick, isMatchMode, type CharacterPick, type MatchMode } from './params';

/** The human seat (Key invariants). Only this seat's view leaves `src/match/`. */
export const HUMAN_SEAT = 0;
export const HUMAN_NAME = 'You';

export interface MatchSetup {
  seats: 2 | 3 | 4;
  /** Classic, or Blitz with every built twist on (spec 0007, AC-3). */
  mode: MatchMode;
  /** A u32; with none the runner draws one. Restart and rematch always draw a new one. */
  seed?: number;
  /** One per table (spec 0005, AC-2). */
  difficulty: Difficulty;
  /**
   * Index 0 = seat 1. When absent the runner draws it once from the first session's seed and
   * keeps it for restart and rematch; every session's `setup` carries it (AC-1).
   */
  lineup?: BotId[];
  /** Spec 0008 AC-11: your pick; absent means `random`. Resolved again every session. */
  character?: CharacterPick;
  /** Spec 0008 AC-11: the session's resolved characters by seat. Set by the runner. */
  characters?: (CharacterId | null)[];
}

export interface MatchErrorContext {
  where: string;
  seed: number;
  setup: MatchSetup;
  engineVersion: number;
  moves: Move[];
}

export type TimerHandle = unknown;

export interface RunnerDeps {
  /** Wall clock in ms (`performance.now()` in the app). */
  clock(): number;
  setTimer(fn: () => void, ms: number): TimerHandle;
  clearTimer(handle: TimerHandle): void;
  /** A fresh u32 seed (`expo-crypto` in the app). */
  randomSeed(): number;
  store: MatchStoreApi;
  /** A match breaking error (AC-14): freeze already happened, this sends it to Sentry. */
  report(error: Error, context: MatchErrorContext): void;
  breadcrumb?(message: string, data?: Record<string, unknown>): void;
  /** False in the production variant: the dev peek returns null (AC-15). */
  allowPeek?: boolean;
}

export type PauseReason = 'button' | 'back' | 'appState';
export type ShakeTarget = CardId | 'draw' | 'meter';

export interface MatchRunner {
  start(): void;
  tapCard(cardId: CardId, stampMs: number): void;
  /**
   * Plays the cards collected by a slide (spec 0007, AC-7), in order: the first goes first, the
   * last lands on top. One card goes the `tapCard` path. Ignored off your `choose` turn.
   */
  playChain(cardIds: readonly CardId[], stampMs: number): void;
  chooseColor(color: Color, stampMs: number): void;
  cancelColor(): void;
  tapDraw(stampMs: number): void;
  keep(stampMs: number): void;
  tapBlitz(stampMs: number): void;
  /**
   * Fires your power (spec 0008 AC-12, AC-13, AC-17): the aim mode's one move. Ignored off your
   * `choose` turn; an engine rejection shakes the meter and leaves a breadcrumb.
   */
  firePower(args: PowerArgs | undefined, stampMs: number): void;
  pause(reason: PauseReason): void;
  resume(): void;
  restart(): void;
  dispose(): void;
  subscribe(listener: (batch: EventBatch) => void): () => void;
  onShake(listener: (target: ShakeTarget) => void): () => void;
  /** Dev only: every seat's hand (null in production). */
  peek(): CardId[][] | null;
  /** Dev only: show or hide the bots' hands in the store. */
  setPeek(on: boolean): void;
  /** Seed, setup and moves: enough to replay the match exactly. */
  replay(): { seed: number; setup: MatchSetup; engineVersion: number; moves: Move[] } | null;
}

type TimerKey = 'deadline' | 'settle' | 'bot' | 'result';
const TIMER_KEYS: readonly TimerKey[] = ['deadline', 'settle', 'bot', 'result'];

interface Timer {
  targetActiveMs: number;
  handle: TimerHandle | null;
}

interface Session {
  generation: number;
  setup: MatchSetup;
  seed: number;
  state: MatchState;
  moves: Move[];
  clock: { originMs: number; pausedAtMs: number | null; pausedTotalMs: number };
  heldTap: { kind: 'card' | 'draw'; cardId: CardId | null } | null;
  /** Index = seat; seat 0's stream is unused. */
  botRng: RngState[];
  timers: Record<TimerKey, Timer | null>;
  /**
   * Bot moves already stamped, sorted by `at`, then `late` before `turn`, then seat. The `bot`
   * timer is always armed for the head (spec 0005, Data model sketch).
   */
  botQueue: BotEntry[];
  /** What pause covered, restored on resume. */
  beforePause: { status: MatchStatus; overlay: MatchOverlay } | null;
  batchId: number;
}

/** A turn decision, or a late BLITZ! call (AC-9). */
interface BotEntry {
  kind: 'turn' | 'late';
  move: SeatMove;
}

/** Queue order: `at`, then `late` before `turn`, then seat. */
function entryBefore(a: BotEntry, b: BotEntry): boolean {
  if (a.move.at !== b.move.at) return a.move.at < b.move.at;
  if (a.kind !== b.kind) return a.kind === 'late';
  return a.move.seat < b.move.seat;
}

type Published = { total: number };

function seatMetaFor(lineup: readonly BotId[]): SeatMeta[] {
  return [
    { name: HUMAN_NAME, tag: null },
    ...lineup.map((id) => {
      const bot = botProfile(id);
      return { name: bot.name, tag: bot.tag };
    }),
  ];
}

function needsColorId(id: CardId): boolean {
  const face = cardOf(id).face;
  return face === 'wild' || face === 'wild4';
}

function resultSummary(
  event: Extract<EngineEvent, { type: 'matchOver' }>,
  state: MatchState,
  names: readonly string[],
  mode: MatchMode,
): ResultSummary {
  const stats = event.stats[HUMAN_SEAT];
  const mine = event.result.find((p) => p.seat === HUMAN_SEAT);
  // Spec 0007 AC-17: Blitz shows the engine's value as is; Classic has no line.
  const longestChain = mode === 'blitz' ? (stats?.longestChain ?? 0) : null;
  // Spec 0008 AC-18: the same rule for the fires you made.
  const powersFired = mode === 'blitz' ? (stats?.powersFired ?? 0) : null;
  return {
    rows: event.result.map((p) => ({
      seat: p.seat,
      name: names[p.seat] ?? `Seat ${p.seat}`,
      place: p.place,
      cardsLeft: p.cardsLeft,
    })),
    you: {
      cardsPlayed: stats?.cardsPlayed ?? 0,
      stacksPassed: stats?.stacksPassed ?? 0,
      blitzMisses: stats?.blitzMisses ?? 0,
    },
    longestChain,
    powersFired,
    matchTimeMs: state.now,
    turnCount: state.turnCount,
    reason: event.reason,
    youWon: mine?.place === 1,
  };
}

export function createMatchRunner(setup: MatchSetup, deps: RunnerDeps): MatchRunner {
  if (
    ![2, 3, 4].includes(setup.seats) ||
    !isMatchMode(setup.mode) ||
    !isDifficulty(setup.difficulty)
  ) {
    throw new Error(`createMatchRunner: bad setup ${JSON.stringify(setup)}`);
  }
  if (
    setup.lineup !== undefined &&
    (setup.lineup.length !== setup.seats - 1 || !setup.lineup.every(isBotId))
  ) {
    throw new Error(`createMatchRunner: bad lineup ${JSON.stringify(setup.lineup)}`);
  }
  if (setup.character !== undefined && !isCharacterPick(setup.character)) {
    throw new Error(`createMatchRunner: bad character ${JSON.stringify(setup.character)}`);
  }
  const character: CharacterPick = setup.character ?? 'random';
  const { store } = deps;
  const { difficulty } = setup;
  const batchListeners = new Set<(batch: EventBatch) => void>();
  const shakeListeners = new Set<(target: ShakeTarget) => void>();
  let generation = 0;
  let session: Session | null = null;
  /** Resolved once, from the first session's seed when not given, then kept (AC-1). */
  let lineup: BotId[] | null = setup.lineup ? [...setup.lineup] : null;
  /** Index = seat; seat 0 has none. Built with the lineup. */
  let policies: (Policy | null)[] = [];

  // ---------------------------------------------------------------------------
  // Clock and timers (every target is active match time, never wall time)

  function activeNow(s: Session): number {
    const wall = s.clock.pausedAtMs ?? deps.clock();
    return wall - s.clock.originMs - s.clock.pausedTotalMs;
  }

  /** A JS stamp in active time, raised to at least `state.now`. */
  function stampToActive(s: Session, stampMs: number): { at: number; lagMs: number } {
    const raw = stampMs - s.clock.originMs - s.clock.pausedTotalMs;
    return { at: Math.max(raw, s.state.now), lagMs: Math.max(0, s.state.now - raw) };
  }

  function clearHandle(s: Session, key: TimerKey): void {
    const t = s.timers[key];
    if (t && t.handle !== null) {
      deps.clearTimer(t.handle);
      t.handle = null;
    }
  }

  function clearTimer(s: Session, key: TimerKey): void {
    clearHandle(s, key);
    s.timers[key] = null;
  }

  function clearAllTimers(s: Session): void {
    for (const key of TIMER_KEYS) clearTimer(s, key);
  }

  /** Removes a timer and returns its target. */
  function takeTimer(s: Session, key: TimerKey): number | null {
    const t = s.timers[key];
    if (!t) return null;
    clearTimer(s, key);
    return t.targetActiveMs;
  }

  const timerCallbacks: Record<TimerKey, (s: Session) => void> = {
    deadline: onDeadlineTimer,
    settle: (s) => onRunnerTimer(s, 'settle'),
    bot: (s) => onRunnerTimer(s, 'bot'),
    result: onResultTimer,
  };

  /** Sets a wall timer for a stored target. Paused sessions keep the target, not a handle. */
  function armHandle(s: Session, key: TimerKey): void {
    const t = s.timers[key];
    if (!t || s.clock.pausedAtMs !== null) return;
    clearHandle(s, key);
    const grace = key === 'deadline' ? INPUT_GRACE_MS : 0;
    const delay = Math.max(0, t.targetActiveMs - activeNow(s) + grace);
    const gen = s.generation;
    t.handle = deps.setTimer(() => {
      const current = s.timers[key];
      if (current) current.handle = null;
      guarded(gen, 'timer:' + key, () => timerCallbacks[key](s));
    }, delay);
  }

  function setTimer(s: Session, key: TimerKey, targetActiveMs: number): void {
    clearHandle(s, key);
    s.timers[key] = { targetActiveMs, handle: null };
    armHandle(s, key);
  }

  // ---------------------------------------------------------------------------
  // Guards and failure

  function live(gen: number): Session | null {
    if (gen !== generation || !session || session.generation !== gen) return null;
    return session;
  }

  function guarded(gen: number, where: string, fn: () => void): void {
    const s = live(gen);
    if (!s || store.getState().status === 'error') return;
    try {
      fn();
    } catch (error) {
      fail(s, error, where);
    }
  }

  function fail(s: Session, error: unknown, where: string): void {
    if (store.getState().status === 'error') return;
    clearAllTimers(s);
    s.botQueue = [];
    s.heldTap = null;
    store.setState({ status: 'error', overlay: 'error', pendingPrism: null, blitzArmed: false });
    const err = error instanceof Error ? error : new Error(String(error));
    deps.report(err, {
      where,
      seed: s.seed,
      setup: s.setup,
      engineVersion: ENGINE_VERSION,
      moves: [...s.moves],
    });
  }

  function shake(target: ShakeTarget): void {
    for (const listener of shakeListeners) listener(target);
  }

  function crumb(message: string, data?: Record<string, unknown>): void {
    deps.breadcrumb?.(message, data);
  }

  // ---------------------------------------------------------------------------
  // Publish

  function publish(
    s: Session,
    at: number,
    events: readonly EngineEvent[],
    kind: 'create' | 'seat' | 'settle' | 'tick',
  ): Published {
    const v = view(s.state, HUMAN_SEAT);
    const hints = legalPlays(v);
    const prev = store.getState();
    const filtered = filterEvents(events, HUMAN_SEAT);
    const durations = batchDurations(filtered);
    const over = s.state.phase === 'over';
    const yours = v.current === HUMAN_SEAT;

    if (!yours) s.heldTap = null;

    const chainMap =
      !over && yours && v.turn.stage === 'choose' && v.rules.twists.chains
        ? buildChainMap(v)
        : null;

    const keepArmed = prev.blitzArmed && !over && yours && prev.view?.hand.length === v.hand.length;
    const pickerValid =
      prev.pendingPrism !== null && !over && yours && hints.playable.includes(prev.pendingPrism);

    let status = prev.status;
    if (over) status = 'over';
    else if (status === 'dealing' && kind === 'settle') status = 'playing';

    let overlay = prev.overlay;
    if (overlay === 'colorPicker' && !pickerValid) overlay = 'none';

    const banner =
      kind === 'settle' && yours && v.turn.stage === 'choose'
        ? { kind: 'yourTurn' as const, key: s.state.turnCount }
        : prev.banner;

    let result = prev.result;
    const overEvent = events.find(
      (e): e is Extract<EngineEvent, { type: 'matchOver' }> => e.type === 'matchOver',
    );
    if (overEvent) {
      const names = prev.seatMeta.map((m) => m.name);
      result = resultSummary(overEvent, s.state, names, s.setup.mode);
    }

    store.setState({
      status,
      view: v,
      hints,
      chainMap,
      overlay,
      pendingPrism: pickerValid ? prev.pendingPrism : null,
      blitzArmed: keepArmed,
      banner,
      result,
      peek: prev.peek !== null ? peekHands(s) : null,
    });

    if (overEvent) {
      clearTimer(s, 'settle');
      clearTimer(s, 'bot');
      clearTimer(s, 'deadline');
      s.botQueue = [];
      setTimer(s, 'result', overEvent.at + RESULT_DELAY_MS);
    }

    if (filtered.length > 0) {
      const batch: EventBatch = {
        id: ++s.batchId,
        generation: s.generation,
        startAt: at,
        events: filtered,
        durations,
        view: v,
        immediate: kind === 'tick',
      };
      for (const listener of batchListeners) listener(batch);
    }
    return { total: sumDurations(durations) };
  }

  // ---------------------------------------------------------------------------
  // The pump: every move goes through here (spec 0004, The pump)

  function applyMove(s: Session, move: Move): ApplyResult {
    const result = apply(s.state, move);
    if (result.ok) {
      s.state = result.state;
      s.moves.push(move);
    }
    return result;
  }

  /** Applies a `tick` at each deadline due at or before `until`, in order. */
  function pumpTicks(s: Session, until: number): void {
    for (;;) {
      if (s.state.phase !== 'playing') return;
      const deadline = nextDeadline(s.state);
      if (deadline === null || deadline > until) return;
      const tick: Move = { type: 'tick', at: deadline };
      const result = applyMove(s, tick);
      if (!result.ok) throw new Error(`tick at ${deadline} rejected: ${result.error}`);
      publish(s, deadline, result.events, 'tick');
    }
  }

  function armDeadline(s: Session): void {
    const deadline = nextDeadline(s.state);
    if (deadline === null) {
      clearTimer(s, 'deadline');
      return;
    }
    if (s.timers.deadline?.targetActiveMs === deadline && s.timers.deadline.handle !== null) return;
    setTimer(s, 'deadline', deadline);
  }

  /**
   * Runs the runner's own moves (settles and queued bot moves) due at or before `until`,
   * earliest first; at equal times a settle goes first, then the queue in its order. Timers
   * can fire late, so a later move (a tick, a human tap) must never overtake one of them: it
   * would push `state.now` past it and the engine would reject it as stale.
   */
  function catchUp(s: Session, until: number): void {
    for (;;) {
      if (s.state.phase !== 'playing') return;
      const settle = s.timers.settle?.targetActiveMs ?? Infinity;
      const bot = s.botQueue[0]?.move.at ?? Infinity;
      if (Math.min(settle, bot) > until) return;
      if (settle <= bot) runSettle(s, takeTimer(s, 'settle'));
      else runBotEntry(s);
    }
  }

  /**
   * Due runner moves first (unless the caller is `catchUp` itself), then due ticks, then the
   * move, then publish, then re-arm the deadline. Returns null when the match ended before
   * the move, else its apply result.
   */
  function pump(
    s: Session,
    move: Move,
    kind: 'seat' | 'settle',
    caughtUp = false,
  ): (ApplyResult & { published?: Published }) | null {
    if (!caughtUp) catchUp(s, move.at);
    pumpTicks(s, move.at);
    if (s.state.phase !== 'playing') return null;
    const result = applyMove(s, move);
    const published = result.ok ? publish(s, move.at, result.events, kind) : undefined;
    if (s.state.phase === 'playing') armDeadline(s);
    return { ...result, published };
  }

  /** After a play, draw or keep: the new turn (or drawn decision) waits for its settle. */
  function scheduleSettle(s: Session, at: number, budgetMs: number): void {
    if (s.state.phase !== 'playing' || s.state.turn.stage !== 'awaitingSettle') return;
    setTimer(s, 'settle', Math.max(s.state.now, at + budgetMs));
  }

  function afterSeatMove(s: Session, move: Move, published: Published | undefined): void {
    const kinds: readonly Move['type'][] = ['play', 'draw', 'keep', 'firePower'];
    if (kinds.includes(move.type)) {
      scheduleSettle(s, move.at, published?.total ?? 0);
    }
  }

  // ---------------------------------------------------------------------------
  // Timer callbacks

  function onDeadlineTimer(s: Session): void {
    const now = activeNow(s);
    catchUp(s, now);
    pumpTicks(s, now);
    if (s.state.phase === 'playing') armDeadline(s);
  }

  /**
   * The `settle` and `bot` timers run everything due by now, in order. A callback that fires
   * before its target (an early wall timer, or a stale handle for a target that moved) only
   * re-arms, so nothing ever runs ahead of its time.
   */
  function onRunnerTimer(s: Session, key: 'settle' | 'bot'): void {
    const t = s.timers[key];
    if (!t) return;
    const now = activeNow(s);
    if (t.targetActiveMs > now) {
      armHandle(s, key);
      return;
    }
    catchUp(s, now);
  }

  function runSettle(s: Session, target: number | null): void {
    if (target === null) return;
    const at = Math.max(s.state.now, target);
    const result = pump(s, { type: 'settle', at }, 'settle', true);
    if (result === null) return;
    if (!result.ok) throw new Error(`settle at ${at} rejected: ${result.error}`);
    afterSettle(s, at);
  }

  // ---------------------------------------------------------------------------
  // The bot queue (spec 0005, AC-9, Data model sketch)

  /** Points the one `bot` timer at the queue head, or clears it. */
  function rearmBot(s: Session): void {
    const head = s.botQueue[0];
    if (!head) {
      clearTimer(s, 'bot');
      return;
    }
    const t = s.timers.bot;
    if (
      t &&
      t.targetActiveMs === head.move.at &&
      (t.handle !== null || s.clock.pausedAtMs !== null)
    )
      return;
    setTimer(s, 'bot', head.move.at);
  }

  function enqueueBot(s: Session, entry: BotEntry): void {
    const i = s.botQueue.findIndex((e) => entryBefore(entry, e));
    if (i < 0) s.botQueue.push(entry);
    else s.botQueue.splice(i, 0, entry);
    rearmBot(s);
  }

  /** A late call still counts only while the seat may call and its window is open at `at`. */
  function lateCallValid(s: Session, seat: number, at: number): boolean {
    if (!legalPlays(view(s.state, seat)).canCallBlitz) return false;
    return s.state.blitzWindows.some(
      (w) => w.seat === seat && w.deadline !== null && w.deadline > at,
    );
  }

  /** Runs the queue head (called from `catchUp`, which already ran everything due before it). */
  function runBotEntry(s: Session): void {
    const entry = s.botQueue.shift();
    rearmBot(s);
    if (!entry) return;
    const move = entry.move;
    if (entry.kind === 'late') {
      // After catch up and due ticks, right before apply; a stale call is dropped, never an error.
      pumpTicks(s, move.at);
      if (s.state.phase !== 'playing' || !lateCallValid(s, move.seat, move.at)) return;
    }
    const result = pump(s, move, 'seat', true);
    if (result === null) return;
    if (!result.ok) {
      throw new Error(`bot move ${JSON.stringify(move)} rejected: ${result.error}`);
    }
    afterSeatMove(s, move, result.published);
  }

  function onResultTimer(s: Session): void {
    s.timers.result = null;
    if (store.getState().status === 'over') store.setState({ overlay: 'result' });
  }

  // ---------------------------------------------------------------------------
  // Turn hand off after a settle

  function botStream(s: Session, seat: number): RngState {
    const rng = s.botRng[seat];
    if (!rng) throw new Error(`no bot stream for seat ${seat}`);
    return rng;
  }

  /**
   * Late BLITZ! rolls (AC-9): each bot seat whose window this settle opened and which has not
   * called draws `lateCallDelay`, in seat order, before any turn decision at this settle.
   */
  function rollLateCalls(s: Session, at: number): void {
    const opened = at + s.state.rules.blitzCallMs;
    for (let seat = 1; seat < s.state.seats.length; seat++) {
      if (!s.state.blitzWindows.some((w) => w.seat === seat && w.deadline === opened)) continue;
      if (s.state.seats[seat]?.calledBlitz) continue;
      if (s.botQueue.some((e) => e.kind === 'late' && e.move.seat === seat)) continue;
      const delay = lateCallDelay(difficulty, botStream(s, seat));
      if (delay === null) continue;
      enqueueBot(s, { kind: 'late', move: { type: 'callBlitz', seat, at: at + delay } });
    }
  }

  function afterSettle(s: Session, at: number): void {
    if (s.state.phase !== 'playing') return;
    rollLateCalls(s, at);
    const seat = s.state.current;
    const stage = s.state.turn.stage;
    if (stage !== 'choose' && stage !== 'drawnDecision') return;
    if (seat === HUMAN_SEAT) {
      applyHeldTap(s, at);
      return;
    }
    const rng = botStream(s, seat);
    const policy = policies[seat];
    const id = lineup?.[seat - 1];
    if (!policy || !id) throw new Error(`no bot for seat ${seat}`);
    const v = view(s.state, seat);
    const intent = policy(v, rng);
    if (!intent) throw new Error(`bot ${id} on seat ${seat} passed on its own turn`);
    // The think time comes from the same stream, right after the decision (AC-10).
    const moveAt = at + botThinkMs(id, difficulty, v, rng);
    enqueueBot(s, { kind: 'turn', move: { ...intent, at: moveAt } as SeatMove });
  }

  function applyHeldTap(s: Session, at: number): void {
    const held = s.heldTap;
    s.heldTap = null;
    if (!held) return;
    const hints = humanHints(s);
    if (held.kind === 'draw') {
      if (hints.canDraw) humanMove(s, { type: 'draw', seat: HUMAN_SEAT }, at);
      else shake('draw');
      return;
    }
    const card = held.cardId as CardId;
    if (!hints.playable.includes(card)) {
      shake(card);
      return;
    }
    if (needsColorId(card)) openPicker(card);
    else humanPlay(s, [card], undefined, at);
  }

  // ---------------------------------------------------------------------------
  // Human input

  function humanHints(s: Session): LegalPlays {
    return legalPlays(view(s.state, HUMAN_SEAT));
  }

  function yourTurnSettling(s: Session): boolean {
    return s.state.current === HUMAN_SEAT && s.state.turn.stage === 'awaitingSettle';
  }

  /** Sends a human move at an active time. An unexpected rejection only shakes (AC-14). */
  function humanMove(s: Session, intent: MoveIntent, at: number, shakeTarget?: ShakeTarget): void {
    const move = { ...intent, at } as Move;
    const result = pump(s, move, 'seat');
    if (result === null) return;
    if (!result.ok) {
      crumb('human move rejected', { move, error: result.error });
      if (shakeTarget !== undefined) shake(shakeTarget);
      return;
    }
    afterSeatMove(s, move, result.published);
  }

  /** One play move. An armed BLITZ! rides along when the play leaves exactly 1 card. */
  function humanPlay(
    s: Session,
    cards: readonly CardId[],
    color: Color | undefined,
    at: number,
  ): void {
    const intent: Omit<PlayMove, 'at'> = { type: 'play', seat: HUMAN_SEAT, cards: [...cards] };
    if (color !== undefined) intent.color = color;
    const left = (s.state.seats[HUMAN_SEAT]?.hand.length ?? 0) - cards.length;
    if (store.getState().blitzArmed && left === 1) intent.blitz = true;
    humanMove(s, intent, at, cards[0]);
  }

  /** A tap on a hand card (spec 0004, AC-5), and a slide that collected one card. */
  function tapIn(s: Session, cardId: CardId, stampMs: number): void {
    if (yourTurnSettling(s)) {
      s.heldTap = { kind: 'card', cardId };
      return;
    }
    if (!humanHints(s).playable.includes(cardId)) {
      shake(cardId);
      return;
    }
    if (needsColorId(cardId)) {
      openPicker(cardId);
      return;
    }
    if (store.getState().overlay === 'colorPicker') {
      store.setState({ overlay: 'none', pendingPrism: null });
    }
    humanPlay(s, [cardId], undefined, stampToActive(s, stampMs).at);
  }

  function openPicker(card: CardId): void {
    store.setState({ overlay: 'colorPicker', pendingPrism: card });
  }

  /** Runs a human input on the live, unpaused, playable session. */
  function input(where: string, fn: (s: Session) => void): void {
    const s = session;
    if (!s) return;
    guarded(s.generation, where, () => {
      if (s.clock.pausedAtMs !== null) return;
      if (s.state.phase !== 'playing') return;
      fn(s);
    });
  }

  // ---------------------------------------------------------------------------
  // Sessions

  function peekHands(s: Session): CardId[][] | null {
    if (!deps.allowPeek) return null;
    return s.state.seats.map((seat) => [...seat.hand]);
  }

  function newSession(seed: number): void {
    generation += 1;
    if (!lineup) lineup = drawLineup(seed, (setup.seats - 1) as 1 | 2 | 3);
    const seated = lineup;
    if (policies.length === 0) {
      policies = [null, ...seated.map((id) => makeBotPolicy(id, difficulty))];
    }
    const rules =
      setup.mode === 'blitz'
        ? resolveRules('classic', { seats: setup.seats, twists: builtTwists() })
        : resolveRules('classic', { seats: setup.seats });
    // Spec 0008 AC-8, AC-11: resolved from each session's seed, so restart and rematch re-pick.
    const characters = resolveCharacters(seed, setup.mode, character, seated);
    const created = createMatch({ seed, rules, characters });
    const s: Session = {
      generation,
      setup: { ...setup, difficulty, lineup: [...seated], character, characters: [...characters] },
      seed,
      state: created.state,
      moves: [],
      clock: { originMs: deps.clock(), pausedAtMs: null, pausedTotalMs: 0 },
      heldTap: null,
      botRng: created.state.seats.map((_, seat) => seedRng(deriveSeed(seed, seat))),
      timers: { deadline: null, settle: null, bot: null, result: null },
      botQueue: [],
      beforePause: null,
      batchId: 0,
    };
    session = s;
    store.setState(
      { ...initialMatchState, seatMeta: seatMetaFor(seated), difficulty, mode: setup.mode },
      true,
    );
    guarded(s.generation, 'start', () => {
      const { total } = publish(s, 0, created.events, 'create');
      setTimer(s, 'settle', 0 + total);
      armDeadline(s);
    });
  }

  function endSession(): void {
    if (session) clearAllTimers(session);
    session = null;
    generation += 1;
  }

  return {
    start() {
      if (session) return;
      newSession(setup.seed ?? deps.randomSeed() >>> 0);
    },

    tapCard(cardId, stampMs) {
      input('tapCard', (s) => tapIn(s, cardId, stampMs));
    },

    playChain(cardIds, stampMs) {
      input('playChain', (s) => {
        const [first] = cardIds;
        if (first === undefined) return;
        if (cardIds.length === 1) {
          tapIn(s, first, stampMs);
          return;
        }
        // Chains never wait for a settle (AC-8): off your `choose` turn the slide is ignored.
        if (s.state.current !== HUMAN_SEAT || s.state.turn.stage !== 'choose') return;
        if (store.getState().overlay === 'colorPicker') {
          store.setState({ overlay: 'none', pendingPrism: null });
        }
        humanPlay(s, cardIds, undefined, stampToActive(s, stampMs).at);
      });
    },

    chooseColor(color, stampMs) {
      input('chooseColor', (s) => {
        const card = store.getState().pendingPrism;
        if (card === null) return;
        store.setState({ overlay: 'none', pendingPrism: null });
        if (!humanHints(s).playable.includes(card)) {
          shake(card);
          return;
        }
        humanPlay(s, [card], color, stampToActive(s, stampMs).at);
      });
    },

    cancelColor() {
      const s = session;
      if (!s) return;
      guarded(s.generation, 'cancelColor', () => {
        if (store.getState().overlay !== 'colorPicker') return;
        store.setState({ overlay: 'none', pendingPrism: null });
      });
    },

    tapDraw(stampMs) {
      input('tapDraw', (s) => {
        if (yourTurnSettling(s)) {
          s.heldTap = { kind: 'draw', cardId: null };
          return;
        }
        if (!humanHints(s).canDraw) return;
        humanMove(s, { type: 'draw', seat: HUMAN_SEAT }, stampToActive(s, stampMs).at, 'draw');
      });
    },

    keep(stampMs) {
      input('keep', (s) => {
        if (yourTurnSettling(s)) {
          shake('draw');
          return;
        }
        if (!humanHints(s).canKeep) return;
        humanMove(s, { type: 'keep', seat: HUMAN_SEAT }, stampToActive(s, stampMs).at);
      });
    },

    tapBlitz(stampMs) {
      input('tapBlitz', (s) => {
        const v = view(s.state, HUMAN_SEAT);
        const { at, lagMs } = stampToActive(s, stampMs);
        const windowOpen = v.blitzDeadlines.some((w) => w.seat === HUMAN_SEAT);
        if (windowOpen && v.hand.length === 1 && !v.calledBlitz) {
          humanMove(s, { type: 'callBlitz', seat: HUMAN_SEAT }, at);
          return;
        }
        const lit = blitzLit(v, legalPlays(v).playable.length, store.getState().chainMap);
        if (lit) {
          store.setState({ blitzArmed: true });
          return;
        }
        if (lagMs > 0) crumb('BLITZ! tap arrived after its deadline', { lagMs });
      });
    },

    firePower(args, stampMs) {
      input('firePower', (s) => {
        if (s.state.current !== HUMAN_SEAT || s.state.turn.stage !== 'choose') return;
        const intent: MoveIntent =
          args === undefined
            ? { type: 'firePower', seat: HUMAN_SEAT }
            : { type: 'firePower', seat: HUMAN_SEAT, args };
        humanMove(s, intent, stampToActive(s, stampMs).at, 'meter');
      });
    },

    pause(reason) {
      const s = session;
      if (!s) return;
      guarded(s.generation, 'pause', () => {
        const { status, overlay } = store.getState();
        if (status === 'over' || status === 'error' || s.clock.pausedAtMs !== null) return;
        s.clock.pausedAtMs = deps.clock();
        for (const key of TIMER_KEYS) clearHandle(s, key);
        s.beforePause = { status, overlay };
        store.setState({ status: 'paused', overlay: 'pause' });
        crumb('match paused', { reason });
      });
    },

    resume() {
      const s = session;
      if (!s) return;
      guarded(s.generation, 'resume', () => {
        if (s.clock.pausedAtMs === null) return;
        s.clock.pausedTotalMs += deps.clock() - s.clock.pausedAtMs;
        s.clock.pausedAtMs = null;
        const before = s.beforePause ?? { status: 'playing' as const, overlay: 'none' as const };
        s.beforePause = null;
        store.setState({ status: before.status, overlay: before.overlay });
        for (const key of TIMER_KEYS) armHandle(s, key);
      });
    },

    restart() {
      endSession();
      newSession(deps.randomSeed() >>> 0);
    },

    dispose() {
      endSession();
    },

    subscribe(listener) {
      batchListeners.add(listener);
      return () => batchListeners.delete(listener);
    },

    onShake(listener) {
      shakeListeners.add(listener);
      return () => shakeListeners.delete(listener);
    },

    peek() {
      return session ? peekHands(session) : null;
    },

    setPeek(on) {
      const s = session;
      store.setState({ peek: on && s ? peekHands(s) : null });
    },

    replay() {
      const s = session;
      if (!s) return null;
      return { seed: s.seed, setup: s.setup, engineVersion: ENGINE_VERSION, moves: [...s.moves] };
    },
  };
}
