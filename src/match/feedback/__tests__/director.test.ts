// Spec 0012 AC-1, AC-3, AC-5, AC-7, AC-8: the director fires each cue on its beat, clears on a new
// generation or a pause (never replaying), drops late cues, detunes bots, runs the fuse loop and
// the countdowns from the store, and plays "Too slow".
import { createMatch, resolveRules, view, type PlayerView } from '@/engine';
import type { EventBatch, FilteredEvent } from '@/match/events';
import { batchDurations, CHAIN_STAGGER_MS } from '@/match/budget';
import {
  endMatchMusic,
  playCue,
  restartMatchMusic,
  setLoopGain,
  startLoop,
  stopLoop,
} from '@/services/audio';
import { BOT_DETUNE_CENTS, BOT_GAIN, LATE_DROP_MS } from '@/services/audio/mix';
import { haptic } from '@/services/haptics';
import { createMatchStore, type MatchClock, type MatchStoreApi } from '@/stores/matchStore';
import { settingsStore } from '@/stores/settingsStore';

import { startFeedback } from '../director';

jest.mock('@/services/audio', () => ({
  endMatchMusic: jest.fn(),
  restartMatchMusic: jest.fn(),
  playCue: jest.fn(),
  startLoop: jest.fn(),
  setLoopGain: jest.fn(),
  stopLoop: jest.fn(),
}));
jest.mock('@/services/haptics', () => ({ haptic: jest.fn() }));

const play = playCue as jest.Mock;
const buzz = haptic as jest.Mock;

const CLOCK: MatchClock = { originMs: 0, pausedTotalMs: 0, pausedAtMs: null, offsetMs: 0 };
const BASE: PlayerView = (() => {
  const { state } = createMatch({ seed: 3, rules: resolveRules('classic', { seats: 4 }) });
  const v = view(state, 0);
  return { ...v, phase: 'playing', turn: { ...v.turn, deadline: null }, bomb: null };
})();

let wall = 0;
let store: MatchStoreApi;
let listener: ((batch: EventBatch) => void) | null;
let stop: () => void;

const runner = {
  subscribe(fn: (batch: EventBatch) => void) {
    listener = fn;
    return () => {
      listener = null;
    };
  },
};

function publish(events: FilteredEvent[], generation = 1, v: PlayerView = BASE) {
  listener?.({
    id: 1,
    generation,
    startAt: 0,
    events,
    durations: batchDurations(events),
    view: v,
    immediate: false,
  });
}

const STEP_MS = 5;

/** Moves the wall clock and the fake timers together, in small steps so no timer runs late. */
function advance(ms: number) {
  if (ms === 0) return void jest.advanceTimersByTime(0);
  for (let left = ms; left > 0; left -= STEP_MS) {
    const step = Math.min(STEP_MS, left);
    wall += step;
    jest.advanceTimersByTime(step);
  }
}

const playedIds = () => play.mock.calls.map((c) => c[0] as string);

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  wall = 0;
  settingsStore.setState({ soundOn: true, musicOn: true, hapticsOn: true });
  store = createMatchStore();
  store.setState({ view: BASE, clock: CLOCK });
  stop = startFeedback(runner, { store, now: () => wall, random: () => 1 });
});

afterEach(() => {
  stop();
  jest.useRealTimers();
});

const chain = (seat: number): FilteredEvent => ({
  type: 'cardsPlayed',
  at: 0,
  seat,
  cards: [1, 2, 3],
});

describe('on the beat (AC-3)', () => {
  it('plays your 3 card chain at 0, 90 and 180 ms, then chain.3 with heavy', () => {
    publish([chain(0)]);
    advance(0);
    expect(playedIds()).toEqual(['card.play']);
    advance(CHAIN_STAGGER_MS);
    expect(playedIds()).toEqual(['card.play', 'card.play']);
    advance(CHAIN_STAGGER_MS);
    expect(playedIds()).toEqual(['card.play', 'card.play', 'card.play', 'chain.3']);
    expect(buzz.mock.calls.map((c) => c[0])).toEqual(['light', 'heavy']);
    expect(play.mock.calls[2]?.[1]).toMatchObject({ rate: 2 ** (2 / 12), repeat: true });
  });

  it('a bot chain plays at BOT_GAIN with a detune and no haptic (AC-5)', () => {
    publish([chain(1)]);
    advance(500);
    expect(play.mock.calls.every((c) => c[1].gain === BOT_GAIN)).toBe(true);
    expect(play.mock.calls[0]?.[1].detuneCents).toBe(BOT_DETUNE_CENTS);
    expect(buzz).not.toHaveBeenCalled();
  });

  it('a new generation clears every pending cue', () => {
    publish([chain(0)]);
    advance(0);
    publish([], 2);
    advance(500);
    expect(playedIds()).toEqual(['card.play']);
  });

  it('a pause drops pending cues for good, even after resume', () => {
    publish([chain(0)]);
    advance(0);
    store.setState({ clock: { ...CLOCK, pausedAtMs: 10 } });
    advance(100);
    store.setState({ clock: CLOCK });
    advance(500);
    expect(playedIds()).toEqual(['card.play']);
  });

  it('plays every cue of the batch that started a hold (spec 0013 AC-17)', () => {
    // The tutorial director subscribes first and holds inside its listener, so the store is
    // already held when this director sees the same batch.
    store.setState({ clock: { ...CLOCK, pausedAtMs: 0 }, onHold: true });
    publish([chain(0)]);
    advance(500);
    expect(playedIds()).toEqual(['card.play', 'card.play', 'card.play', 'chain.3']);
  });

  it('a hold drops cues still pending from an earlier batch, like a pause', () => {
    publish([chain(0)]);
    advance(0);
    store.setState({ clock: { ...CLOCK, pausedAtMs: 10 }, onHold: true });
    advance(500);
    expect(playedIds()).toEqual(['card.play']);
  });

  it(`drops a cue that would fire more than ${LATE_DROP_MS} ms late`, () => {
    publish([chain(0)]);
    // The JS thread stalls: the wall jumps before the timers can run.
    wall += 400;
    jest.advanceTimersByTime(400);
    // Link 0 was due at 0 (400 late), link 1 at 90 (310 late), link 2 at 180 (220 late).
    expect(playedIds()).toEqual(['card.play', 'chain.3']);
  });
});

describe('the fuse loop (AC-8)', () => {
  const lit = (holder: number): FilteredEvent => ({
    type: 'bombLit',
    at: 0,
    holder,
    fuseMs: 18_000,
  });

  it('starts at the lit beat, re-gains on a pass and stops on the blast', () => {
    publish([lit(0)]);
    advance(0);
    expect(startLoop).toHaveBeenCalledWith('bomb.fuse', 1);
    publish([{ type: 'bombPassed', at: 0, from: 0, to: 2 }]);
    advance(0);
    expect(setLoopGain).toHaveBeenCalledWith(BOT_GAIN);
    publish([{ type: 'bombExploded', at: 0, holder: 2 }]);
    advance(0);
    expect(stopLoop).toHaveBeenCalledTimes(1);
  });

  it('stops on a pause and restarts on resume at the holder gain', () => {
    const v = { ...BASE, bomb: { holder: 1, fuseMs: 18_000, explodesAt: 30_000 } };
    store.setState({ view: v });
    publish([lit(1)], 1, v);
    advance(0);
    store.setState({ clock: { ...CLOCK, pausedAtMs: 5 } });
    expect(stopLoop).toHaveBeenCalledTimes(1);
    store.setState({ clock: CLOCK });
    expect(startLoop).toHaveBeenLastCalledWith('bomb.fuse', BOT_GAIN);
  });

  it('restarts when sound comes back on with the bomb lit (AC-1)', () => {
    store.setState({ view: { ...BASE, bomb: { holder: 0, fuseMs: 18_000, explodesAt: 30_000 } } });
    settingsStore.setState({ soundOn: false });
    settingsStore.setState({ soundOn: true });
    expect(startLoop).toHaveBeenCalledWith('bomb.fuse', 1);
  });

  it('a new generation stops it', () => {
    publish([lit(0)]);
    advance(0);
    publish([], 2);
    expect(stopLoop).toHaveBeenCalled();
  });
});

describe('countdowns (AC-7)', () => {
  it('ticks 3, 2, 1 on your turn and re-arms without repeating a second', () => {
    store.setState({ view: { ...BASE, current: 0, turn: { ...BASE.turn, deadline: 5000 } } });
    advance(2000);
    expect(playedIds()).toEqual(['clock.tick']);
    // Any re-arm (a new publish of the same deadline) must not tick the same second again.
    store.setState({ clock: { ...CLOCK } });
    advance(3000);
    expect(playedIds()).toEqual(['clock.tick', 'clock.tick', 'clock.tick']);
    expect(buzz.mock.calls.map((c) => c[0])).toEqual(['tick', 'tick', 'tick']);
  });

  it('a pause clears them', () => {
    store.setState({ view: { ...BASE, current: 0, turn: { ...BASE.turn, deadline: 5000 } } });
    store.setState({ clock: { ...CLOCK, pausedAtMs: 0 } });
    advance(6000);
    expect(play).not.toHaveBeenCalled();
  });
});

it('"Too slow" plays slam.thud with a light haptic', () => {
  const cue = {
    target: 1,
    opensAt: 100,
    closesAt: 1000,
    twin: 2,
    open: false,
    mine: 'none' as const,
    reactMs: null,
  };
  store.setState({ slam: cue });
  store.setState({ slam: { ...cue, mine: 'late' } });
  store.setState({ slam: { ...cue, mine: 'late', open: false } });
  expect(playedIds()).toEqual(['slam.thud']);
  expect(buzz).toHaveBeenCalledWith('light');
});

it('unsubscribing clears everything', () => {
  publish([chain(0)]);
  stop();
  advance(1000);
  expect(play).not.toHaveBeenCalled();
});

describe('the music hooks (AC-9, AC-12)', () => {
  const over = (place: number) =>
    ({
      type: 'matchOver',
      at: 0,
      reason: 'out',
      result: [
        { seat: 0, place, cardsLeft: 0, handPoints: 0 },
        { seat: 1, place: place === 1 ? 2 : 1, cardsLeft: 0, handPoints: 0 },
      ],
      stats: [],
    }) as unknown as FilteredEvent;

  it('fades the match loop at matchOver and plays the stinger as a ducking cue', () => {
    publish([over(1)]);
    advance(0);
    expect(endMatchMusic).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledWith('match.win', expect.objectContaining({ ducks: true }));
  });

  it('fades the loop even with sound off', () => {
    settingsStore.setState({ soundOn: false });
    publish([over(2)]);
    advance(0);
    expect(endMatchMusic).toHaveBeenCalledTimes(1);
  });

  it(`still stops the fuse and ends the match loop when matchOver fires over ${LATE_DROP_MS} ms late`, () => {
    publish([
      { type: 'bombLit', at: 0, holder: 1, fuseMs: 18_000 } as FilteredEvent,
      { type: 'bombPassed', at: 0, from: 1, to: 0 } as FilteredEvent,
    ]);
    advance(2000);
    expect(startLoop).toHaveBeenCalledTimes(1);
    publish([over(1)]);
    // The final move stalls the JS thread, or the app comes back from the background late.
    wall += 1000;
    jest.advanceTimersByTime(5000);
    expect(stopLoop).toHaveBeenCalledTimes(1);
    expect(endMatchMusic).toHaveBeenCalledTimes(1);
    // The stale stinger itself still drops (AC-3).
    expect(playedIds()).not.toContain('match.win');
  });

  it(`applies a fuse gain change that runs over ${LATE_DROP_MS} ms late`, () => {
    publish([{ type: 'bombLit', at: 0, holder: 0, fuseMs: 18_000 } as FilteredEvent]);
    advance(2000);
    publish([{ type: 'bombPassed', at: 0, from: 0, to: 2 }]);
    wall += 1000;
    jest.advanceTimersByTime(5000);
    expect(setLoopGain).toHaveBeenLastCalledWith(BOT_GAIN);
  });

  it('brings the match loop back on a new generation', () => {
    publish([chain(0)], 1);
    expect(restartMatchMusic).toHaveBeenCalledTimes(1);
    publish([chain(0)], 1);
    expect(restartMatchMusic).toHaveBeenCalledTimes(1);
    publish([chain(0)], 2);
    expect(restartMatchMusic).toHaveBeenCalledTimes(2);
  });
});
