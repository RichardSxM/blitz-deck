// The match runner (spec 0004, Decision and API surface): the imperative shell that owns the
// engine state, the active match clock and every timer. It publishes seat 0's view to the
// match store and pushes filtered event batches to the timeline, sending `settle` when each
// batch's presentation budget elapses. Truth lives only here (Key invariants).

import { botThinkMs, lateCallDelay, makeBotPolicy, planTurn, slamDelay } from '@/bots/policy';
import { entryBefore, slamEntryStale, turnEntryStale, type BotEntryKind } from '@/bots/queue';
import { botProfile, drawLineup, isBotId, isDifficulty } from '@/bots/roster';
import { scriptedPolicy, type ScriptedTurn } from '@/bots/scripted';
import type { BotId, BotPolicy, Difficulty } from '@/bots/types';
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
  slamTwin,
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
  PlayerView,
  Policy,
  PowerArgs,
  RngState,
  Ruleset,
  SeatMove,
  CharacterId,
  Deal,
  Seat,
  SeatStats,
  Twists,
} from '@/engine';
import {
  initialMatchState,
  type HeldCue,
  type MatchOverlay,
  type MatchStatus,
  type MatchStoreApi,
  type ResultSummary,
  type SeatMeta,
  type SlamCue,
  type SlamMine,
} from '@/stores/matchStore';
import type { AnalyticsEvent, MatchSetupProps, MatchStatsProps } from '@/services/analyticsEvents';
import type { AwardResult, MatchAwardInput } from '@/stores/profileStore';

import {
  batchDurations,
  BOMB_DIGITS_MS,
  INPUT_GRACE_MS,
  LATE_TAP_MS,
  RELAXED_DRAW_MS,
  RELAXED_FUSE_MAX_MS,
  RELAXED_FUSE_MIN_MS,
  RELAXED_TURN_MS,
  RESULT_DELAY_MS,
  SLAM_FLOOR_MS,
  sumDurations,
} from './budget';
import { blitzLit } from './blitzRule';
import { buildChainMap } from './chainMap';
import { resolveCharacters } from './characters';
import { filterEvents, type EventBatch } from './events';
import { isCharacterPick, isMatchMode, type CharacterPick, type MatchMode } from './params';
import { matchXpInputFrom, ownedCharacters, playablePick, type UnlockId } from './progression';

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
  /**
   * Spec 0015 AC-13: your owned characters at this session's start, which Random draws from.
   * Set by the runner when it has a profile, so a replay deals the same characters later.
   * Absent means the full roster.
   */
  pool?: CharacterId[];
  /**
   * Spec 0010 AC-7: a screen reader was on at this Blitz session's start, so its clocks are
   * relaxed. Set by the runner, absent otherwise, so a replay rebuilds the same ruleset.
   */
  relaxedClock?: true;
  /**
   * Spec 0013 AC-3: a tutorial scene. Needs `seed`, `lineup` and `characters`; its bots play
   * their scripts and its ruleset turns on only the twists it names.
   */
  drill?: DrillSetup;
}

/** One tutorial scene's table (spec 0013 AC-3). Plain JSON, so an error report replays it. */
export interface DrillSetup {
  deal: Deal;
  /** Keyed by bot seat. */
  script: Record<Seat, ScriptedTurn[]>;
  twists: Partial<Twists>;
  /** Both fuse bounds, when the bomb is on. */
  fuseMs?: number;
  turnMs?: number;
  /** Every scripted bot thinks exactly this long. */
  thinkMs: number;
}

const ALL_TWISTS_OFF: Twists = {
  chains: false,
  meter: false,
  slamIn: false,
  shotClock: false,
  bomb: false,
};

/**
 * The session's ruleset: Classic, or Blitz with every built twist and maybe the relaxed clock,
 * which also relaxes the bomb's fuse (spec 0011 AC-8). A drill turns on only its own twists and
 * timings; the relaxed values still win on top (spec 0013 AC-3).
 */
export function rulesFor(
  setup: Pick<MatchSetup, 'seats' | 'mode' | 'relaxedClock' | 'drill'>,
): Ruleset {
  const relaxed = setup.relaxedClock && {
    turnMs: RELAXED_TURN_MS,
    drawDecisionMs: RELAXED_DRAW_MS,
    fuseMinMs: RELAXED_FUSE_MIN_MS,
    fuseMaxMs: RELAXED_FUSE_MAX_MS,
  };
  const drill = setup.drill;
  if (drill) {
    return resolveRules('classic', {
      seats: setup.seats,
      twists: { ...ALL_TWISTS_OFF, ...drill.twists },
      ...(drill.turnMs !== undefined && { turnMs: drill.turnMs }),
      ...(drill.fuseMs !== undefined && { fuseMinMs: drill.fuseMs, fuseMaxMs: drill.fuseMs }),
      ...relaxed,
    });
  }
  if (setup.mode !== 'blitz') return resolveRules('classic', { seats: setup.seats });
  return resolveRules('classic', {
    seats: setup.seats,
    twists: builtTwists(),
    ...relaxed,
  });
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
  /**
   * Spec 0017 AC-8: product analytics. `match_started` and `match_ended` go out through it, at
   * most once per match and never for a drill. Absent (tests, the tutorial): nothing is sent.
   */
  track?(event: AnalyticsEvent): void;
  /**
   * Spec 0018 AC-5: a non tutorial match finished and was awarded (the ad pacing counts it).
   * Never called for a quit, a restart mid match, a drill or a runner with no profile.
   */
  onMatchFinished?(): void;
  /** False in the production variant: the dev peek returns null (AC-15). */
  allowPeek?: boolean;
  /**
   * Spec 0009 AC-5: measures JS wall time minus UI thread time (5 round trips, the shortest
   * wins) and calls `done` with it. Absent (tests), the offset stays 0.
   */
  calibrateClock?(done: (offsetMs: number) => void): void;
  /**
   * Spec 0010 AC-7: whether a screen reader is on, read at each session start. Absent (tests)
   * means off.
   */
  screenReaderOn?(): boolean;
  /**
   * Spec 0015 AC-3, AC-13: the profile. Gives the owned pool at each session start and takes
   * the award at the first non drill `matchOver`. Absent or null (tests): no award, and the
   * full roster plays.
   */
  profile?: RunnerProfile | null;
  /**
   * Spec 0015 AC-8: your saved character pick, read again at every session after the first, so
   * an unlock card's Use plays from the very next match. Absent: the setup's pick every time.
   */
  currentPick?(): CharacterPick;
}

export interface RunnerProfile {
  owned(): UnlockId[];
  awardMatch(input: MatchAwardInput): AwardResult;
}

export type PauseReason = 'button' | 'back' | 'appState';
export type ShakeTarget = CardId | 'draw' | 'meter';

export interface MatchRunner {
  start(): void;
  /**
   * A tap on a hand card, stamped at touch down on the UI thread (spec 0009 AC-5). While the
   * card is your slam twin it sends `slam`, never a play (AC-6).
   */
  tapCard(cardId: CardId, stampMs: number): void;
  /**
   * Plays the cards collected by a slide (spec 0007, AC-7), in order: the first goes first, the
   * last lands on top. One card goes the `tapCard` path. Ignored off your `choose` turn.
   */
  playChain(cardIds: readonly CardId[], stampMs: number): void;
  chooseColor(color: Color, stampMs: number): void;
  cancelColor(): void;
  /** A tap on the draw pile, stamped at touch down on the UI thread (spec 0009 AC-5). */
  tapDraw(stampMs: number): void;
  keep(stampMs: number): void;
  /** The accessibility "Slam" action (spec 0009 AC-16): JS stamped, ignored with no twin. */
  slam(): void;
  tapBlitz(stampMs: number): void;
  /**
   * Spec 0011 AC-13: "Bomb, 5 seconds" was said for your hold. Sets the store's `bombWarned`
   * while you hold the bomb; ignored otherwise.
   */
  markBombWarned(): void;
  /**
   * Fires your power (spec 0008 AC-12, AC-13, AC-17): the aim mode's one move. Ignored off your
   * `choose` turn; an engine rejection shakes the meter and leaves a breadcrumb.
   */
  firePower(args: PowerArgs | undefined, stampMs: number): void;
  pause(reason: PauseReason): void;
  resume(): void;
  /**
   * Spec 0013 AC-3a: freezes active time like pause, but input stays live and the status and
   * overlay never change. Idempotent. A pause during a hold pauses; resume returns to held.
   */
  hold(on: boolean): void;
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
  /** Spec 0010 AC-5: the wall time the handle should fire (grace included), set when armed. */
  wallTargetMs: number | null;
}

/** Spec 0010 AC-15: your timeout's breadcrumb, sent once the next turn settles. */
interface ClockCrumb {
  stage: 'choose' | 'drawnDecision';
  deadline: number;
  lateMs: number;
  yielded: boolean;
  /** Turn taps dropped after the timeout ran (AC-5). */
  lateTaps: number;
}

interface Session {
  generation: number;
  setup: MatchSetup;
  seed: number;
  state: MatchState;
  moves: Move[];
  clock: {
    originMs: number;
    pausedAtMs: number | null;
    pausedTotalMs: number;
    /** Wall time the last pause began: a touch that started before it is dropped (AC-5). */
    lastPausedAtMs: number | null;
    /**
     * Spec 0013 AC-3a: wall time the hold began. When a hold and a pause overlap, the later one
     * takes the earlier one's start, so the frozen span is counted once.
     */
    heldAtMs: number | null;
  };
  /** JS wall time minus UI thread time (spec 0009 AC-5). Added to every UI thread stamp. */
  clockOffsetMs: number;
  heldTap: { kind: 'card' | 'draw'; cardId: CardId | null } | null;
  /** Your twin tapped while its window was pending: sent right after the window's settle (AC-6). */
  heldSlam: { cardId: CardId } | null;
  /** The slam window you last saw, and your part in it (spec 0009). */
  win: WindowTrack | null;
  /** Your unclaimed twin for `LATE_TAP_MS` after its window closed (AC-7). */
  lastTwin: { cardId: CardId; closesAt: number; untilWallMs: number } | null;
  /** The lag of your last UI stamped move, for the slam breadcrumb (AC-18). */
  lastLagMs: number;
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
  /**
   * Spec 0010 AC-5: the deadline timer's last fire: how late it ran past its wall target, and
   * whether it took the one yield. Reset whenever the timer is armed again.
   */
  deadlineFire: { lateMs: number; yielded: boolean };
  /** Spec 0010 AC-15: your last timeout, until the next settle sends its breadcrumb. */
  clockCrumb: ClockCrumb | null;
  /** Spec 0013 AC-3: a scripted seat that waited, asked again only on a later turn. */
  drillWait: { seat: number; turn: number } | null;
  /** Spec 0015 AC-4: at most one award per session. */
  award: 'pending' | 'awarded';
  /** Spec 0017 AC-8: `match_started` went out, so a `match_ended` may follow. */
  startedSent: boolean;
  /** Spec 0017 AC-8: `match_ended` went out (once per match). */
  endedSent: boolean;
}

/** A turn decision, a late BLITZ! call (AC-9), or a slam (spec 0009 AC-8). */
interface BotEntry {
  kind: BotEntryKind;
  move: SeatMove;
  /** A `turn` entry's `state.turnCount` when it was decided (staleness, spec 0009 AC-8). */
  turn?: number;
}

/** One slam window as seat 0 saw it (spec 0009, Runner session). */
interface WindowTrack {
  target: CardId;
  opensAt: number;
  closesAt: number;
  twin: CardId | null;
  open: boolean;
  mine: SlamMine;
  reactMs: number | null;
  myClaimAt: number | null;
  /** Your held move's `at`, when you had one in this window. */
  heldAt: number | null;
  heldDropped: boolean;
  lagMs: number;
}

function slamCue(w: WindowTrack | null): SlamCue | null {
  if (!w) return null;
  const { target, opensAt, closesAt, twin, open, mine, reactMs } = w;
  return { target, opensAt, closesAt, twin, open, mine, reactMs };
}

/** Your queued move, from your own view (spec 0009 AC-15). */
function heldCue(held: Move | null): HeldCue {
  if (held?.type === 'play') {
    const first = held.cards[0];
    return first === undefined ? null : { kind: 'card', cardId: first };
  }
  if (held?.type === 'draw') return { kind: 'draw' };
  return null;
}

type Published = { total: number };

/**
 * Spec 0011 AC-13: whether "Bomb, 5 seconds" is spent for your current hold. False whenever you
 * do not hold the bomb. A hold that starts at `BOMB_DIGITS_MS` or less spends it at once (the
 * "Bomb on you" line already gave the seconds); otherwise it carries over until the warning.
 */
export function warnedFor(
  prev: { view: PlayerView | null; bombWarned: boolean },
  v: PlayerView,
  at: number,
  over: boolean,
): boolean {
  const bomb = v.bomb;
  if (over || bomb?.holder !== HUMAN_SEAT) return false;
  if (prev.view?.bomb?.holder === HUMAN_SEAT) return prev.bombWarned;
  const left = bomb.explodesAt === null ? bomb.fuseMs : bomb.explodesAt - at;
  return left <= BOMB_DIGITS_MS;
}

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

/** `SeatStats` to the snake_case analytics properties, one to one (spec 0017 AC-8). */
function statsProps(stats: SeatStats | undefined): MatchStatsProps {
  return {
    cards_played: stats?.cardsPlayed ?? 0,
    chains: stats?.chains ?? 0,
    longest_chain: stats?.longestChain ?? 0,
    slams: stats?.slams ?? 0,
    stacks_passed: stats?.stacksPassed ?? 0,
    bomb_blasts: stats?.bombBlasts ?? 0,
    blitz_misses: stats?.blitzMisses ?? 0,
    timeouts: stats?.timeouts ?? 0,
    powers_fired: stats?.powersFired ?? 0,
  };
}

function resultSummary(
  event: Extract<EngineEvent, { type: 'matchOver' }>,
  state: MatchState,
  names: readonly string[],
  mode: MatchMode,
  award: AwardResult | null,
): ResultSummary {
  const stats = event.stats[HUMAN_SEAT];
  const mine = event.result.find((p) => p.seat === HUMAN_SEAT);
  // Spec 0007 AC-17: Blitz shows the engine's value as is; Classic has no line.
  const longestChain = mode === 'blitz' ? (stats?.longestChain ?? 0) : null;
  // Spec 0008 AC-18: the same rule for the fires you made.
  const powersFired = mode === 'blitz' ? (stats?.powersFired ?? 0) : null;
  // Spec 0009 AC-17: and for your winning slams.
  const slams = mode === 'blitz' ? (stats?.slams ?? 0) : null;
  // Spec 0010 AC-14: and for your timeouts.
  const timeouts = mode === 'blitz' ? (stats?.timeouts ?? 0) : null;
  // Spec 0011 AC-15: and for the blasts you took.
  const blasts = mode === 'blitz' ? (stats?.bombBlasts ?? 0) : null;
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
    slams,
    timeouts,
    blasts,
    matchTimeMs: state.now,
    turnCount: state.turnCount,
    reason: event.reason,
    youWon: mine?.place === 1,
    award,
    bonusClaimed: false,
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
  if (
    setup.drill !== undefined &&
    (setup.seed === undefined ||
      setup.lineup === undefined ||
      setup.characters === undefined ||
      setup.characters.length !== setup.seats)
  ) {
    throw new Error('createMatchRunner: a drill needs seed, lineup and characters');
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

  /** The wall time active time froze at (a pause, a hold, or both), else null. */
  function frozenAt(s: Session): number | null {
    return s.clock.pausedAtMs ?? s.clock.heldAtMs;
  }

  function activeNow(s: Session): number {
    const wall = frozenAt(s) ?? deps.clock();
    return wall - s.clock.originMs - s.clock.pausedTotalMs;
  }

  /** A JS wall stamp in active time, no later than the frozen instant while held (AC-3a). */
  function rawActive(s: Session, wallMs: number): number {
    const frozen = frozenAt(s);
    const wall = frozen === null ? wallMs : Math.min(wallMs, frozen);
    return wall - s.clock.originMs - s.clock.pausedTotalMs;
  }

  /** A JS stamp in active time, raised to at least `state.now`. */
  function stampToActive(s: Session, stampMs: number): { at: number; lagMs: number } {
    const raw = rawActive(s, stampMs);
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
    if (!t || frozenAt(s) !== null) return;
    clearHandle(s, key);
    const grace = key === 'deadline' ? INPUT_GRACE_MS : 0;
    const delay = Math.max(0, t.targetActiveMs - activeNow(s) + grace);
    t.wallTargetMs = deps.clock() + delay;
    if (key === 'deadline') s.deadlineFire = { lateMs: 0, yielded: false };
    const gen = s.generation;
    t.handle = deps.setTimer(() => {
      const current = s.timers[key];
      if (current) current.handle = null;
      guarded(gen, 'timer:' + key, () => timerCallbacks[key](s));
    }, delay);
  }

  function setTimer(s: Session, key: TimerKey, targetActiveMs: number): void {
    clearHandle(s, key);
    s.timers[key] = { targetActiveMs, handle: null, wallTargetMs: null };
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
    s.heldSlam = null;
    s.clockCrumb = null;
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
  // Slam windows as seat 0 sees them (spec 0009, AC-7, AC-14, AC-17, AC-18)

  function humanTwin(s: Session): CardId | null {
    return slamTwin(view(s.state, HUMAN_SEAT));
  }

  /**
   * The ring, countdowns and audio freeze at `pausedAtMs`, so a hold publishes its start there
   * too (spec 0013 AC-3a, AC-17), with `onHold` telling the two apart.
   */
  function publishClock(s: Session): void {
    const { originMs, pausedTotalMs } = s.clock;
    store.setState({
      clock: { originMs, pausedTotalMs, pausedAtMs: frozenAt(s), offsetMs: s.clockOffsetMs },
      onHold: s.clock.heldAtMs !== null,
    });
  }

  /** AC-18: one breadcrumb per window you claimed in or had a held move in. No other data. */
  function slamCrumb(w: WindowTrack, at: number | null, outcome: string): void {
    crumb('slam', { opensAt: w.opensAt, closesAt: w.closesAt, at, lagMs: w.lagMs, outcome });
  }

  /** Follows this batch's window events for seat 0. Called by `publish` before it writes. */
  function trackSlam(s: Session, events: readonly EngineEvent[]): void {
    for (const e of events) {
      if (e.type === 'slamWindowOpened') {
        s.win = {
          target: e.target,
          opensAt: e.opensAt,
          closesAt: e.closesAt,
          twin: humanTwin(s),
          open: true,
          mine: 'none',
          reactMs: null,
          myClaimAt: null,
          heldAt: null,
          heldDropped: false,
          lagMs: 0,
        };
        s.lastTwin = null;
      } else if (e.type === 'moveHeld' && e.seat === HUMAN_SEAT && s.win) {
        s.win.heldAt = s.state.heldMove?.at ?? e.at;
        s.win.lagMs = s.lastLagMs;
      } else if (e.type === 'heldMoveRejected' && e.seat === HUMAN_SEAT && s.win) {
        s.win.heldDropped = true;
      } else if (e.type === 'slamWindowClosed' && s.win?.open) {
        closeTrack(s, s.win, e.winner);
      }
    }
  }

  function closeTrack(s: Session, w: WindowTrack, winner: number | null): void {
    w.open = false;
    s.heldSlam = null;
    if (winner === HUMAN_SEAT && w.myClaimAt !== null) {
      w.mine = 'won';
      w.reactMs = w.myClaimAt - w.opensAt;
    } else if (w.myClaimAt !== null) {
      // The only way to lose a claim: the next seat's held move had an earlier `at` (AC-14).
      w.mine = 'late';
    }
    if (w.myClaimAt !== null) {
      slamCrumb(w, w.myClaimAt, winner === HUMAN_SEAT ? 'won' : 'heldBeatYou');
    } else if (w.heldAt !== null) {
      slamCrumb(w, w.heldAt, w.heldDropped ? 'heldDropped' : 'heldApplied');
    }
    if (w.twin !== null && winner !== HUMAN_SEAT) {
      s.lastTwin = {
        cardId: w.twin,
        closesAt: w.closesAt,
        untilWallMs: deps.clock() + LATE_TAP_MS,
      };
    }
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
    trackSlam(s, events);
    // Spec 0010 AC-6: your timeout closes anything you had open in the same publish.
    const timedOut = events.some((e) => e.type === 'timeout' && e.seat === HUMAN_SEAT);

    const chainMap =
      !over && yours && v.turn.stage === 'choose' && v.rules.twists.chains
        ? buildChainMap(v)
        : null;

    // Spec 0011 AC-7: a blast on you closes nothing, so an armed BLITZ! survives its draw.
    const blastOnYou = events.some((e) => e.type === 'bombExploded' && e.holder === HUMAN_SEAT);
    const keepArmed =
      prev.blitzArmed &&
      !over &&
      !timedOut &&
      yours &&
      (blastOnYou || prev.view?.hand.length === v.hand.length);
    const bombWarned = warnedFor(prev, v, at, over);
    const pickerValid =
      prev.pendingPrism !== null &&
      !over &&
      !timedOut &&
      yours &&
      hints.playable.includes(prev.pendingPrism);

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
      result = resultSummary(overEvent, s.state, names, s.setup.mode, awardOnce(s, overEvent));
      sendEnded(s, overEvent);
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
      slam: slamCue(s.win),
      held: heldCue(v.heldMove),
      bombWarned,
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

  /**
   * One `tick` at a deadline. A tick that moves the turn into waiting for `settle` (a slam won,
   * or a held move applied, at a window's close, or a timeout) schedules that settle with its
   * batch's budget, as a seat move does (spec 0009 AC-7). A tick that leaves the stage where it
   * was, such as a bomb blast, schedules nothing and moves no settle (spec 0011 AC-6), even
   * when it lands in `awaitingSettle`.
   */
  function runTick(s: Session, deadline: number): void {
    const stageBefore = s.state.turn.stage;
    const result = applyMove(s, { type: 'tick', at: deadline });
    if (!result.ok) throw new Error(`tick at ${deadline} rejected: ${result.error}`);
    for (const e of result.events) {
      if (e.type !== 'timeout' || e.seat !== HUMAN_SEAT) continue;
      flushClockCrumb(s);
      // A tap, settle or bot move can run the timeout before the deadline timer fires (a stall
      // where other work reaches JS first). The timer never measured it, so measure it here.
      const t = s.timers.deadline;
      const pending = t && t.targetActiveMs === deadline && t.handle !== null;
      const lateMs =
        pending && t.wallTargetMs !== null
          ? Math.max(s.deadlineFire.lateMs, deps.clock() - t.wallTargetMs)
          : s.deadlineFire.lateMs;
      s.clockCrumb = { stage: e.stage, deadline, ...s.deadlineFire, lateMs, lateTaps: 0 };
    }
    const { total } = publish(s, deadline, result.events, 'tick');
    const movedIn = stageBefore !== 'awaitingSettle' && s.state.turn.stage === 'awaitingSettle';
    if (movedIn && !s.timers.settle) scheduleSettle(s, deadline, total);
  }

  /** Applies a `tick` at each deadline due at or before `until`, in order. */
  function pumpTicks(s: Session, until: number): void {
    for (;;) {
      if (s.state.phase !== 'playing') return;
      const deadline = nextDeadline(s.state);
      if (deadline === null || deadline > until) return;
      runTick(s, deadline);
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
   * Runs everything due at or before `until`, earliest first: ticks, settles and queued bot
   * moves. At equal times a tick goes first (a move at a deadline would be rejected), then a
   * settle, then the queue in its order. Timers can fire late, so a later move (a human tap)
   * must never overtake one of them: it would push `state.now` past it and the engine would
   * reject it as stale. A tick can schedule a settle (spec 0009 AC-7), which runs here too.
   */
  function catchUp(s: Session, until: number): void {
    for (;;) {
      if (s.state.phase !== 'playing') return;
      const settle = s.timers.settle?.targetActiveMs ?? Infinity;
      const bot = s.botQueue[0]?.move.at ?? Infinity;
      const tick = nextDeadline(s.state) ?? Infinity;
      if (Math.min(settle, bot, tick) > until) return;
      if (tick <= settle && tick <= bot) {
        runTick(s, tick);
        if (s.state.phase === 'playing') armDeadline(s);
      } else if (settle <= bot) runSettle(s, takeTimer(s, 'settle'));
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

  /**
   * Spec 0010 AC-5: a deadline timer that fires more than `INPUT_GRACE_MS` past its wall target
   * (a stall) yields once before running due ticks, so a tap already queued has a chance to land
   * first. Best effort: JS does not order a zero delay timer after queued work. Never while paused
   * (pause clears the handle, the yield's included).
   */
  function onDeadlineTimer(s: Session): void {
    const t = s.timers.deadline;
    if (t && t.wallTargetMs !== null) {
      const lateMs = deps.clock() - t.wallTargetMs;
      s.deadlineFire.lateMs = lateMs;
      if (lateMs > INPUT_GRACE_MS && !s.deadlineFire.yielded) {
        s.deadlineFire.yielded = true;
        const gen = s.generation;
        t.handle = deps.setTimer(() => {
          const current = s.timers.deadline;
          if (current) current.handle = null;
          guarded(gen, 'timer:deadline', () => runDeadline(s));
        }, 0);
        return;
      }
    }
    runDeadline(s);
  }

  function runDeadline(s: Session): void {
    const now = activeNow(s);
    catchUp(s, now);
    pumpTicks(s, now);
    if (s.state.phase === 'playing') armDeadline(s);
  }

  /** Spec 0010 AC-15: your last timeout's breadcrumb. No other data. */
  function flushClockCrumb(s: Session): void {
    const c = s.clockCrumb;
    if (!c) return;
    s.clockCrumb = null;
    crumb('clock', { ...c });
  }

  /**
   * Spec 0010 AC-5: a turn tap after your timeout ran (your turn is over, the next one has not
   * settled) is dropped silently, with no shake, and counted on that timeout's breadcrumb.
   */
  function droppedAfterTimeout(s: Session): boolean {
    const c = s.clockCrumb;
    if (!c || s.state.current === HUMAN_SEAT) return false;
    c.lateTaps += 1;
    return true;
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
    flushClockCrumb(s);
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
    if (t && t.targetActiveMs === head.move.at && (t.handle !== null || frozenAt(s) !== null))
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
    // After catch up and due ticks, right before apply, a stale entry is dropped, never an
    // error (spec 0005 AC-9; spec 0009 AC-8): the table moved on since it was stamped.
    pumpTicks(s, move.at);
    if (s.state.phase !== 'playing') return;
    if (entry.kind === 'late' && !lateCallValid(s, move.seat, move.at)) return;
    if (entry.kind === 'turn' && turnEntryStale(s.state, move, entry.turn ?? -1)) return;
    if (entry.kind === 'slam' && slamEntryStale(s.state, move)) return;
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

  /**
   * The slam roll (spec 0009 AC-8): at the settle that opened a window, the one bot seat holding
   * the twin draws `slamDelay` from its own stream and queues its slam. Returns that seat when it
   * noticed, so a current bot that will slam makes no turn decision.
   */
  function rollSlam(s: Session, opensAt: number): number | null {
    for (let seat = 1; seat < s.state.seats.length; seat++) {
      const v = view(s.state, seat);
      const card = slamTwin(v);
      if (card === null) continue;
      const id = lineup?.[seat - 1];
      if (!id) throw new Error(`no bot for seat ${seat}`);
      const delay = slamDelay(id, difficulty, v, botStream(s, seat));
      if (delay === null) return null;
      enqueueBot(s, { kind: 'slam', move: { type: 'slam', seat, card, at: opensAt + delay } });
      return seat;
    }
    return null;
  }

  function afterSettle(s: Session, at: number): void {
    if (s.state.phase !== 'playing') return;
    const drill = s.setup.drill !== undefined;
    // A settle opened a window when its `opensAt` is this settle's `at` (spec 0009 AC-8).
    let slammer: number | null = null;
    if (s.state.slamWindow?.opensAt === at) {
      sendHeldSlam(s);
      if (s.state.phase !== 'playing') return;
      // Spec 0013 AC-3: scripted bots never slam and never call BLITZ! late.
      if (!drill) slammer = rollSlam(s, at);
    }
    if (!drill) rollLateCalls(s, at);
    const seat = s.state.current;
    const stage = s.state.turn.stage;
    if (stage !== 'choose' && stage !== 'drawnDecision') return;
    if (seat === slammer) return;
    if (seat === HUMAN_SEAT) {
      applyHeldTap(s, at);
      return;
    }
    if (drill && s.drillWait?.seat === seat && s.drillWait.turn === s.state.turnCount) return;
    const rng = botStream(s, seat);
    const policy = policies[seat];
    const id = lineup?.[seat - 1];
    if (!policy || !id) throw new Error(`no bot for seat ${seat}`);
    const v = view(s.state, seat);
    // The think time comes from the same stream, right after the decision (AC-10), or first
    // while the bot holds the bomb (spec 0011 AC-4).
    const think = s.setup.drill
      ? () => (s.setup.drill as DrillSetup).thinkMs
      : (pv: PlayerView, r: RngState) => botThinkMs(id, difficulty, pv, r);
    const plan = planTurn(policy, think, v, rng);
    if (!plan) {
      // Spec 0013 AC-3: a scripted `wait` queues nothing until the seat's next turn.
      if (drill) {
        s.drillWait = { seat, turn: s.state.turnCount };
        return;
      }
      throw new Error(`bot ${id} on seat ${seat} passed on its own turn`);
    }
    enqueueBot(s, {
      kind: 'turn',
      move: { ...plan.intent, at: at + plan.thinkMs } as SeatMove,
      turn: s.state.turnCount,
    });
  }

  function applyHeldTap(s: Session, settleAt: number): void {
    const held = s.heldTap;
    s.heldTap = null;
    if (!held) return;
    // A held slam sent at this settle may have moved `now` on (spec 0009 AC-6).
    const at = Math.max(settleAt, s.state.now);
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
      // A tap whose catch up ran your timeout first lands after it (spec 0010 AC-5).
      if (droppedAfterTimeout(s)) return;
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

  // ---------------------------------------------------------------------------
  // Slams (spec 0009, AC-5 to AC-7, AC-16)

  /** A UI thread stamp in JS wall time. */
  function uiToWall(s: Session, stampMs: number): number {
    return stampMs + s.clockOffsetMs;
  }

  /** AC-5: a touch that began before the last pause (and so ended after resume) sends nothing. */
  function spannedPause(s: Session, wallMs: number): boolean {
    return s.clock.lastPausedAtMs !== null && wallMs < s.clock.lastPausedAtMs;
  }

  /**
   * AC-6: a stamp (JS wall time) as a claim's `at`: active time with no raise to `now`, clamped
   * to `[opensAt + SLAM_FLOOR_MS, closesAt − 1]`. A touch down at or after `closesAt` is late.
   */
  function slamStampToActive(
    s: Session,
    wallMs: number,
  ): { at: number; lagMs: number; late: boolean } | null {
    const w = s.state.slamWindow;
    if (!w || w.opensAt === null || w.closesAt === null) return null;
    const raw = rawActive(s, wallMs);
    const lagMs = Math.max(0, s.state.now - raw);
    if (raw >= w.closesAt) return { at: raw, lagMs, late: true };
    const at = Math.min(Math.max(raw, w.opensAt + SLAM_FLOOR_MS), w.closesAt - 1);
    return { at, lagMs, late: false };
  }

  /** AC-7, AC-14: a tap that came too late sends nothing and says so. */
  function markLate(s: Session, at: number | null, lagMs: number): void {
    s.lastTwin = null;
    const w = s.win;
    if (!w) return;
    w.mine = 'late';
    w.lagMs = lagMs;
    slamCrumb(w, at, 'late');
    store.setState({ slam: slamCue(w) });
  }

  function sendSlam(s: Session, cardId: CardId, at: number, lagMs: number): void {
    const left = (s.state.seats[HUMAN_SEAT]?.hand.length ?? 0) - 1;
    // An armed BLITZ! rides along when the slam leaves exactly 1 card (AC-6).
    const blitz = store.getState().blitzArmed && left === 1;
    const move: Move = {
      type: 'slam',
      seat: HUMAN_SEAT,
      card: cardId,
      at,
      ...(blitz ? { blitz } : {}),
    };
    const result = pump(s, move, 'seat');
    if (result === null) return;
    if (!result.ok) {
      crumb('human move rejected', { move, error: result.error });
      shake(cardId);
      return;
    }
    const w = s.win;
    if (w?.open) {
      w.myClaimAt = at;
      w.lagMs = lagMs;
      w.mine = 'claimed';
      store.setState({ slam: slamCue(w) });
    }
  }

  /** The early tap held while its window was pending, sent right after that window's settle. */
  function sendHeldSlam(s: Session): void {
    const held = s.heldSlam;
    s.heldSlam = null;
    const w = s.state.slamWindow;
    if (!held || w?.opensAt == null || w.closesAt === null) return;
    if (humanTwin(s) !== held.cardId) return;
    sendSlam(s, held.cardId, Math.min(w.opensAt + SLAM_FLOOR_MS, w.closesAt - 1), 0);
  }

  /**
   * Routes a tap on your twin (AC-6, AC-7): late after its window closed, held while its window
   * is pending, else a claim. Returns false when the tap is not a slam.
   */
  function slamTap(s: Session, cardId: CardId, wallMs: number): boolean {
    const last = s.lastTwin;
    if (last && last.cardId === cardId && deps.clock() <= last.untilWallMs) {
      markLate(s, rawActive(s, wallMs), 0);
      return true;
    }
    // Your twin is already claimed: another tap on it waits with the claim, never a held play
    // that your own slam would then cancel.
    if (view(s.state, HUMAN_SEAT).slamWindow?.myClaim?.card === cardId) return true;
    if (humanTwin(s) !== cardId) return false;
    const conv = slamStampToActive(s, wallMs);
    if (conv === null) {
      s.heldSlam = { cardId };
      return true;
    }
    if (conv.late) markLate(s, conv.at, conv.lagMs);
    else sendSlam(s, cardId, conv.at, conv.lagMs);
    return true;
  }

  /** A tap on a hand card (spec 0004, AC-5), and a slide that collected one card. */
  function tapIn(s: Session, cardId: CardId, stampMs: number): void {
    if (droppedAfterTimeout(s)) return;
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
    const { at, lagMs } = stampToActive(s, stampMs);
    s.lastLagMs = lagMs;
    humanPlay(s, [cardId], undefined, at);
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

  /**
   * Spec 0015 AC-3, AC-4, AC-5: the first `matchOver` of a non drill session awards once.
   * Leaving early never reaches here, and a Rematch is a new session with its own guard.
   */
  function awardOnce(
    s: Session,
    event: Extract<EngineEvent, { type: 'matchOver' }>,
  ): AwardResult | null {
    const profile = deps.profile;
    if (!profile || s.setup.drill !== undefined || s.award !== 'pending') return null;
    // Marked first, so a throw never awards twice. A throw reports but never costs the match its
    // result panel: the panel then shows no XP block.
    s.award = 'awarded';
    try {
      deps.onMatchFinished?.();
    } catch {
      // The ads service never throws; a test double that does must not break the match.
    }
    const mine = event.stats[HUMAN_SEAT];
    try {
      return profile.awardMatch({
        ...matchXpInputFrom(event, HUMAN_SEAT, s.setup.mode, s.setup.difficulty),
        longestChain: mine?.longestChain ?? 0,
        character: s.setup.characters?.[HUMAN_SEAT] ?? null,
      });
    } catch (error) {
      deps.report(error instanceof Error ? error : new Error(String(error)), {
        where: 'award',
        seed: s.seed,
        setup: s.setup,
        engineVersion: ENGINE_VERSION,
        moves: [...s.moves],
      });
      return null;
    }
  }

  function peekHands(s: Session): CardId[][] | null {
    if (!deps.allowPeek) return null;
    return s.state.seats.map((seat) => [...seat.hand]);
  }

  // ---------------------------------------------------------------------------
  // Analytics (spec 0017 AC-8): once per match, never for a drill, never throws into the match.

  function track(event: AnalyticsEvent): void {
    try {
      deps.track?.(event);
    } catch {
      // The analytics service never throws; a test double that does must not break the match.
    }
  }

  function setupProps(s: Session): MatchSetupProps {
    return {
      mode: s.setup.mode,
      seats: s.setup.seats,
      difficulty: s.setup.difficulty,
      character: s.setup.characters?.[HUMAN_SEAT] ?? null,
      seed: s.seed,
    };
  }

  function sendStarted(s: Session): void {
    if (!deps.track || s.setup.drill !== undefined || s.startedSent) return;
    s.startedSent = true;
    track({ name: 'match_started', props: setupProps(s) });
  }

  function sendEnded(s: Session, event: Extract<EngineEvent, { type: 'matchOver' }>): void {
    if (!s.startedSent || s.endedSent) return;
    s.endedSent = true;
    const mine = event.result.find((p) => p.seat === HUMAN_SEAT);
    const placing = mine?.place ?? event.result.length;
    track({
      name: 'match_ended',
      props: {
        ...setupProps(s),
        ...statsProps(event.stats[HUMAN_SEAT]),
        result: placing === 1 ? 'win' : 'loss',
        placing,
        reason: event.reason,
        // Engine time starts at 0 at create and counts active time only.
        duration_ms: event.at,
      },
    });
  }

  /** A live session left by restart or dispose: a quit, with the time and stats so far. */
  function sendQuit(s: Session, reason: 'restart' | 'quit'): void {
    if (!s.startedSent || s.endedSent) return;
    const { status } = store.getState();
    if (status === 'over' || status === 'error') return;
    s.endedSent = true;
    track({
      name: 'match_ended',
      props: {
        ...setupProps(s),
        ...statsProps(s.state.seats[HUMAN_SEAT]?.stats),
        result: 'quit',
        placing: null,
        reason,
        // Pause and hold time are left out (the active clock).
        duration_ms: Math.max(0, Math.round(activeNow(s))),
      },
    });
  }

  function newSession(seed: number): void {
    generation += 1;
    if (!lineup) lineup = drawLineup(seed, (setup.seats - 1) as 1 | 2 | 3);
    const seated = lineup;
    const drill = setup.drill;
    if (drill) {
      // Spec 0013 AC-2, AC-3: fresh scripts every session, so a scene always replays the same.
      const ranOut = (seat: Seat) => crumb('script ran out', { tutorial: true, seat });
      policies = [
        null,
        ...seated.map((_, i): BotPolicy => scriptedPolicy(drill.script[i + 1] ?? [], ranOut)),
      ];
    } else if (policies.length === 0) {
      policies = [null, ...seated.map((id) => makeBotPolicy(id, difficulty))];
    }
    // Spec 0010 AC-7: read at each session start; a change mid match waits for the next one.
    const relaxed = setup.mode === 'blitz' && deps.screenReaderOn?.() === true;
    // Spec 0015 AC-8, AC-13: the saved pick again after the first session, made playable
    // against the owned pool, which travels in the session's setup for an exact replay.
    const asked = !drill && generation > 1 && deps.currentPick ? deps.currentPick() : character;
    const owned = !drill && deps.profile ? deps.profile.owned() : null;
    const pick = owned ? playablePick(asked, owned) : asked;
    const pool = owned ? ownedCharacters(owned) : setup.pool;
    const sessionSetup: MatchSetup = {
      ...setup,
      difficulty,
      lineup: [...seated],
      character: pick,
    };
    delete sessionSetup.relaxedClock;
    if (relaxed) sessionSetup.relaxedClock = true;
    if (pool) sessionSetup.pool = [...pool];
    const rules = rulesFor(sessionSetup);
    // Spec 0008 AC-8, AC-11: resolved from each session's seed, so restart and rematch re-pick.
    // A drill seats exactly the characters it names (spec 0013 AC-3).
    const characters = drill
      ? [...(setup.characters ?? [])]
      : resolveCharacters(seed, setup.mode, pick, seated, pool);
    const created = createMatch(
      drill ? { seed, rules, characters, deal: drill.deal } : { seed, rules, characters },
    );
    const s: Session = {
      generation,
      setup: { ...sessionSetup, characters: [...characters] },
      seed,
      state: created.state,
      moves: [],
      clock: {
        originMs: deps.clock(),
        pausedAtMs: null,
        pausedTotalMs: 0,
        lastPausedAtMs: null,
        heldAtMs: null,
      },
      clockOffsetMs: 0,
      heldTap: null,
      heldSlam: null,
      win: null,
      lastTwin: null,
      lastLagMs: 0,
      botRng: created.state.seats.map((_, seat) => seedRng(deriveSeed(seed, seat))),
      timers: { deadline: null, settle: null, bot: null, result: null },
      botQueue: [],
      beforePause: null,
      batchId: 0,
      deadlineFire: { lateMs: 0, yielded: false },
      clockCrumb: null,
      drillWait: null,
      award: 'pending',
      startedSent: false,
      endedSent: false,
    };
    session = s;
    store.setState(
      {
        ...initialMatchState,
        seatMeta: seatMetaFor(seated),
        difficulty,
        mode: setup.mode,
        relaxedClock: relaxed,
      },
      true,
    );
    guarded(s.generation, 'start', () => {
      publishClock(s);
      // AC-5: always calibrated at match start; taps before it lands use offset 0.
      deps.calibrateClock?.((offsetMs) =>
        guarded(s.generation, 'calibrate', () => {
          s.clockOffsetMs = offsetMs;
          publishClock(s);
        }),
      );
      const { total } = publish(s, 0, created.events, 'create');
      // Spec 0017 AC-8: the deal is published, so the match has started.
      sendStarted(s);
      setTimer(s, 'settle', 0 + total);
      armDeadline(s);
    });
  }

  function endSession(): void {
    if (session) {
      flushClockCrumb(session);
      clearAllTimers(session);
    }
    session = null;
    generation += 1;
  }

  return {
    start() {
      if (session) return;
      newSession(setup.seed ?? deps.randomSeed() >>> 0);
    },

    tapCard(cardId, stampMs) {
      input('tapCard', (s) => {
        const wall = uiToWall(s, stampMs);
        if (spannedPause(s, wall)) return;
        if (slamTap(s, cardId, wall)) return;
        tapIn(s, cardId, wall);
      });
    },

    playChain(cardIds, stampMs) {
      input('playChain', (s) => {
        const [first] = cardIds;
        if (first === undefined) return;
        if (droppedAfterTimeout(s)) return;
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
        const wall = uiToWall(s, stampMs);
        if (spannedPause(s, wall)) return;
        if (droppedAfterTimeout(s)) return;
        if (yourTurnSettling(s)) {
          s.heldTap = { kind: 'draw', cardId: null };
          return;
        }
        if (!humanHints(s).canDraw) return;
        const { at, lagMs } = stampToActive(s, wall);
        s.lastLagMs = lagMs;
        humanMove(s, { type: 'draw', seat: HUMAN_SEAT }, at, 'draw');
      });
    },

    keep(stampMs) {
      input('keep', (s) => {
        if (droppedAfterTimeout(s)) return;
        if (yourTurnSettling(s)) {
          shake('draw');
          return;
        }
        if (!humanHints(s).canKeep) return;
        humanMove(s, { type: 'keep', seat: HUMAN_SEAT }, stampToActive(s, stampMs).at);
      });
    },

    slam() {
      input('slam', (s) => {
        const card = humanHints(s).slammable;
        if (card === null) return;
        const conv = slamStampToActive(s, deps.clock());
        if (conv === null) return;
        if (conv.late) markLate(s, conv.at, conv.lagMs);
        else sendSlam(s, card, conv.at, conv.lagMs);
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

    markBombWarned() {
      const s = session;
      if (!s) return;
      guarded(s.generation, 'markBombWarned', () => {
        const { view: v, bombWarned } = store.getState();
        if (bombWarned || v?.bomb?.holder !== HUMAN_SEAT) return;
        store.setState({ bombWarned: true });
      });
    },

    firePower(args, stampMs) {
      input('firePower', (s) => {
        if (droppedAfterTimeout(s)) return;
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
        const wall = deps.clock();
        // A pause inside a hold freezes from the hold's start (spec 0013 AC-3a).
        s.clock.pausedAtMs = s.clock.heldAtMs ?? wall;
        s.clock.lastPausedAtMs = wall;
        for (const key of TIMER_KEYS) clearHandle(s, key);
        publishClock(s);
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
        // Still held: the frozen span goes on until the hold ends (spec 0013 AC-3a).
        if (s.clock.heldAtMs === null) s.clock.pausedTotalMs += deps.clock() - s.clock.pausedAtMs;
        s.clock.pausedAtMs = null;
        publishClock(s);
        const before = s.beforePause ?? { status: 'playing' as const, overlay: 'none' as const };
        s.beforePause = null;
        store.setState({ status: before.status, overlay: before.overlay });
        for (const key of TIMER_KEYS) armHandle(s, key);
      });
    },

    hold(on) {
      const s = session;
      if (!s) return;
      guarded(s.generation, 'hold', () => {
        const c = s.clock;
        if (on) {
          if (c.heldAtMs !== null) return;
          c.heldAtMs = c.pausedAtMs ?? deps.clock();
          for (const key of TIMER_KEYS) clearHandle(s, key);
          publishClock(s);
          return;
        }
        if (c.heldAtMs === null) return;
        // Released during a pause: the pause keeps the frozen span and resume counts it.
        if (c.pausedAtMs === null) c.pausedTotalMs += deps.clock() - c.heldAtMs;
        c.heldAtMs = null;
        publishClock(s);
        for (const key of TIMER_KEYS) armHandle(s, key);
      });
    },

    restart() {
      if (session) sendQuit(session, 'restart');
      endSession();
      // A drill always replays its own scene (spec 0013 AC-3).
      newSession(setup.drill && setup.seed !== undefined ? setup.seed : deps.randomSeed() >>> 0);
    },

    dispose() {
      if (session) sendQuit(session, 'quit');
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
