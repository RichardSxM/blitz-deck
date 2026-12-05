// The cue map (spec 0012, AC-2, AC-4, AC-5, AC-8, Cue table): every engine event type mapped to
// the sounds and haptics it fires, or to explicit silence. Pure: the director (`director.ts`)
// adds the wall clock, the random bot detune and the actual playing.
//
// "You" is seat 0. A routine bot cue is marked `bot` (it plays at BOT_GAIN with a random detune,
// AC-5); a big moment plays at full gain for every seat. Bots never carry a haptic unless the
// event hits you.

import { slamTwin, type EngineEventType, type PlayerView } from '@/engine';
import type { HapticLevel } from '@/services/haptics';
import type { CueId } from '@/services/audio/cues';
import { BOT_GAIN, chainRate } from '@/services/audio/mix';

import { CHAIN_STAGGER_MS, cardsPlayedMs } from '../budget';
import type { EventBatch, FilteredEvent } from '../events';

/** One sound (with its haptic) at a time inside the batch. */
export interface SoundCue {
  kind: 'sound';
  id: CueId;
  /** Ms after the batch publishes. */
  delayMs: number;
  /** Linear gain: 1, or BOT_GAIN for a routine bot cue. */
  gain: number;
  /** Playback rate: rises per chain link (AC-4), else 1. */
  rate: number;
  /** A routine bot cue: the director adds a random detune (AC-5). */
  bot: boolean;
  haptic?: HapticLevel;
  /** A big moment: the music ducks under it (AC-12, wired with the music slice). */
  ducks: boolean;
  /** Chain links repeat on purpose and skip the same cue gap. */
  repeat?: boolean;
}

/** The `bomb.fuse` loop (AC-8): started, re-gained or stopped at a beat. */
export interface FuseCue {
  kind: 'fuse';
  op: 'start' | 'gain' | 'stop';
  delayMs: number;
  gain: number;
}

export type Cue = SoundCue | FuseCue;

export interface CueContext {
  /** Seat 0's view after the whole batch. */
  view: PlayerView;
  events: readonly FilteredEvent[];
  index: number;
  /** This event's (possibly compressed) duration. */
  duration: number;
}

type EventOf<K extends EngineEventType> = Extract<FilteredEvent, { type: K }>;

/** Typed per event type, so a new engine event fails the typecheck until it is mapped (AC-2). */
export type CueMap = { [K in EngineEventType]: (e: EventOf<K>, ctx: CueContext) => Cue[] };

const YOU = 0;

function sound(
  id: CueId,
  opts: { haptic?: HapticLevel; ducks?: boolean; rate?: number; delayMs?: number } = {},
): SoundCue {
  const cue: SoundCue = {
    kind: 'sound',
    id,
    delayMs: opts.delayMs ?? 0,
    gain: 1,
    rate: opts.rate ?? 1,
    bot: false,
    ducks: opts.ducks ?? false,
  };
  if (opts.haptic) cue.haptic = opts.haptic;
  return cue;
}

/** The same cue as a routine bot cue: BOT_GAIN, detuned by the director, never a haptic. */
function asBot(cue: SoundCue): SoundCue {
  const { haptic: _haptic, ...rest } = cue;
  return { ...rest, gain: BOT_GAIN, bot: true };
}

/** Full gain when `you`, else the routine bot version. */
function youOrBot(you: boolean, cue: SoundCue): SoundCue {
  return you ? cue : asBot(cue);
}

function fuseGain(holder: number): number {
  return holder === YOU ? 1 : BOT_GAIN;
}

/** Link `k`'s lead into a `cardsPlayed` of `n`, scaled like the flights when compressed. */
function linkLeadMs(k: number, n: number, duration: number): number {
  const raw = cardsPlayedMs(n);
  if (raw <= 0) return 0;
  return (duration * CHAIN_STAGGER_MS * k) / raw;
}

const CHAIN_STINGER = { 2: 'chain.2', 3: 'chain.3' } as const;
const CHAIN_HAPTIC = { 2: 'medium', 3: 'heavy' } as const;

const silent = (): Cue[] => [];

export const CUE_MAP: CueMap = {
  matchCreated: silent,
  drawSkipped: silent,
  slamWindowClosed: silent,
  moveHeld: silent,
  meterChanged: silent,
  // The matching `power.*` cue already covers these.
  frozen: silent,
  shieldUp: silent,

  dealt: () => [sound('deal')],
  startCardFlipped: () => [sound('card.play')],

  cardsPlayed: (e, { duration }) => {
    const you = e.seat === YOU;
    const n = e.cards.length;
    const out: Cue[] = e.cards.map((_card, k) =>
      youOrBot(
        you,
        sound('card.play', {
          rate: chainRate(k),
          delayMs: linkLeadMs(k, n, duration),
          haptic: k === 0 ? 'light' : undefined,
        }),
      ),
    );
    out.forEach((cue) => {
      if (cue.kind === 'sound') cue.repeat = true;
    });
    if (n >= 2) {
      const at = linkLeadMs(n - 1, n, duration);
      if (n >= 4) {
        // A 4+ chain is a big moment: full gain for every seat (AC-5).
        out.push(
          sound('chain.4', { delayMs: at, ducks: true, haptic: you ? 'success' : undefined }),
        );
      } else {
        const tier = n as 2 | 3;
        out.push(
          youOrBot(you, sound(CHAIN_STINGER[tier], { delayMs: at, haptic: CHAIN_HAPTIC[tier] })),
        );
      }
    }
    return out;
  },

  cardDrawn: (e, { events, index }) => {
    if (e.reason === 'blitzPenalty') return [];
    if (e.reason === 'draw') {
      const you = e.seat === YOU;
      const firstOfYours = !events
        .slice(0, index)
        .some((p) => p.type === 'cardDrawn' && p.reason === 'draw' && p.seat === e.seat);
      return [
        youOrBot(you, sound('card.draw', { haptic: you && firstOfYours ? 'light' : undefined })),
      ];
    }
    // Penalty, bomb, power, timeout: one draw sound per seat per batch, at its first draw.
    const seen = events
      .slice(0, index)
      .some((p) => p.type === 'cardDrawn' && p.reason === e.reason && p.seat === e.seat);
    return seen ? [] : [asBot(sound('card.draw'))];
  },

  colorChosen: (e) => [youOrBot(e.seat === YOU, sound('wild.color'))],
  directionReversed: () => [sound('reverse')],

  turnSkipped: (e, { events, index }) => {
    if (e.reason === 'freeze') return [];
    // A seat a winning slam jumps over flashes "Skipped" (the `slamAt` rule in `calloutsFor`).
    const slamAt = events.findIndex((p) => p.type === 'slamWon');
    if (index < slamAt) return [];
    return [sound('skip', { haptic: e.seat === YOU ? 'light' : undefined })];
  },

  turnStarted: (e) => (e.seat === YOU ? [sound('turn.you')] : []),
  pileReshuffled: () => [sound('reshuffle')],

  penaltyStacked: (e) => {
    const you = e.target === YOU;
    return [youOrBot(you, sound('penalty.stack', { haptic: you ? 'light' : undefined }))];
  },
  penaltyBounced: (e) => [
    youOrBot(
      e.from === YOU || e.to === YOU,
      sound('penalty.bounce', { haptic: e.to === YOU ? 'medium' : undefined }),
    ),
  ],
  penaltyTaken: (e) => [youOrBot(e.seat === YOU, sound('penalty.hit', { haptic: 'warning' }))],
  shieldDown: (e) => [youOrBot(e.seat === YOU, sound('shield.down'))],

  blitzCalled: (e) => [
    sound('blitz.call', { ducks: true, haptic: e.seat === YOU ? 'success' : undefined }),
  ],
  blitzMissed: (e) => [youOrBot(e.seat === YOU, sound('blitz.miss', { haptic: 'error' }))],

  powerArmed: (e) => (e.seat === YOU ? [sound('power.armed', { haptic: 'medium' })] : []),
  powerFired: (e) => [
    sound(`power.${e.powerId}`, {
      ducks: true,
      haptic: e.seat === YOU || e.target === YOU ? 'heavy' : undefined,
    }),
  ],

  slamWindowOpened: (_e, { view }) =>
    slamTwin(view) !== null ? [sound('slam.ready', { haptic: 'light' })] : [],
  slamWon: (e) => [
    sound('slam.win', { ducks: true, haptic: e.seat === YOU ? 'heavy' : undefined }),
  ],
  heldMoveRejected: (e) =>
    e.seat === YOU ? [sound('slam.thud', { ducks: true, haptic: 'medium' })] : [],

  timeout: (e) => {
    if (e.seat !== YOU) return [];
    return e.stage === 'choose'
      ? [sound('clock.buzzer', { haptic: 'warning' })]
      : [sound('clock.kept', { haptic: 'light' })];
  },

  bombLit: (e) => [
    sound('bomb.lit', { haptic: e.holder === YOU ? 'medium' : undefined }),
    { kind: 'fuse', op: 'start', delayMs: 0, gain: fuseGain(e.holder) },
  ],
  bombPassed: (e) => [
    youOrBot(
      e.to === YOU || e.from === YOU,
      sound('bomb.pass', { haptic: e.to === YOU ? 'light' : undefined }),
    ),
    { kind: 'fuse', op: 'gain', delayMs: 0, gain: fuseGain(e.to) },
  ],
  bombExploded: (e) => [
    { kind: 'fuse', op: 'stop', delayMs: 0, gain: 0 },
    sound('bomb.blast', { ducks: true, haptic: e.holder === YOU ? 'heavy' : undefined }),
  ],

  matchOver: (e) => {
    const won = e.result.some((p) => p.seat === YOU && p.place === 1);
    return [
      { kind: 'fuse', op: 'stop', delayMs: 0, gain: 0 },
      won
        ? sound('match.win', { ducks: true, haptic: 'success' })
        : sound('match.lose', { ducks: true, haptic: 'warning' }),
    ];
  },
};

function cuesOf(event: FilteredEvent, ctx: CueContext): Cue[] {
  // The map is keyed by `event.type`, so this lookup always matches the event's own handler.
  const handler = CUE_MAP[event.type] as (e: FilteredEvent, ctx: CueContext) => Cue[];
  return handler(event, ctx);
}

/**
 * Every cue a batch fires, in order, each `delayMs` after the batch publishes: the summed
 * durations of the events before it (the offsets `calloutsFor` uses) plus its own lead (AC-3).
 */
export function cuesFor(batch: Pick<EventBatch, 'events' | 'durations' | 'view'>): Cue[] {
  const out: Cue[] = [];
  let offset = 0;
  batch.events.forEach((event, index) => {
    const duration = batch.durations[index] ?? 0;
    for (const cue of cuesOf(event, { view: batch.view, events: batch.events, index, duration })) {
      out.push({ ...cue, delayMs: offset + cue.delayMs });
    }
    offset += duration;
  });
  return out;
}
