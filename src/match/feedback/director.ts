// The feedback director (spec 0012, AC-3, AC-5, AC-7, AC-8): the one scheduler that owns every
// match sound and haptic timer. It sees the runner's batches the way `Callouts.tsx` does and
// fires each cue on its animation's beat. A new generation or a pause clears what is pending
// (dropped for good, never replayed); a sound more than LATE_DROP_MS late is dropped, while the
// fuse ops and the match end still run. Countdowns
// and "Too slow" follow the match store. Nothing here sets React state or Zustand per cue: it
// calls the audio and haptics services straight away, and both swallow their own errors.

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
import { matchStore as defaultStore, type MatchStoreApi } from '@/stores/matchStore';
import { settingsStore } from '@/stores/settingsStore';

import type { EventBatch } from '../events';
import { countdownsFor } from './countdowns';
import { cuesFor, type Cue } from './cueMap';

export interface FeedbackDeps {
  store?: MatchStoreApi;
  /** JS wall time, `performance.now()` by default. */
  now?: () => number;
  /** For the bot detune (AC-5): `Math.random` by default. */
  random?: () => number;
}

type Timer = ReturnType<typeof setTimeout>;

/** The stinger cue that also ends the match music (AC-9). */
function endsMatch(cue: Cue): boolean {
  return cue.kind === 'sound' && (cue.id === 'match.win' || cue.id === 'match.lose');
}

/**
 * Subscribes to the runner and the match store and plays the match's feedback. Subscribe it
 * before `runner.start()` so it sees the `dealt` batch. Returns the unsubscribe.
 */
export function startFeedback(
  runner: { subscribe(listener: (batch: EventBatch) => void): () => void },
  deps: FeedbackDeps = {},
): () => void {
  const store = deps.store ?? defaultStore;
  const now = deps.now ?? (() => performance.now());
  const random = deps.random ?? Math.random;

  const cueTimers = new Set<Timer>();
  const tickTimers = new Set<Timer>();
  const firedTicks = new Set<string>();
  let generation: number | null = null;
  /** The fuse loop as the beats left it (AC-8): null when off. */
  let fuseGain: number | null = null;

  const later = (timers: Set<Timer>, ms: number, fn: () => void) => {
    const handle = setTimeout(
      () => {
        timers.delete(handle);
        fn();
      },
      Math.max(0, ms),
    );
    timers.add(handle);
  };
  const clear = (timers: Set<Timer>) => {
    for (const handle of timers) clearTimeout(handle);
    timers.clear();
  };

  const fuseOff = () => {
    if (fuseGain === null) return;
    fuseGain = null;
    stopLoop();
  };

  /** Resume or sound back on: restart the fuse at the current holder's gain if still lit. */
  const fuseRestart = () => {
    const { view, clock } = store.getState();
    const bomb = view?.bomb;
    if (!view || view.phase !== 'playing' || !bomb || clock?.pausedAtMs != null) return;
    fuseGain = bomb.holder === view.seat ? 1 : BOT_GAIN;
    startLoop('bomb.fuse', fuseGain);
  };

  const fire = (cue: Cue) => {
    if (cue.kind === 'fuse') {
      if (cue.op === 'start') {
        fuseGain = cue.gain;
        startLoop('bomb.fuse', cue.gain);
      } else if (cue.op === 'gain') {
        if (fuseGain === null) return;
        fuseGain = cue.gain;
        setLoopGain(cue.gain);
      } else {
        fuseOff();
      }
      return;
    }
    // AC-9: the match loop fades at `matchOver` whatever `soundOn` says; the stinger is an SFX.
    if (endsMatch(cue)) endMatchMusic();
    const detuneCents = cue.bot ? (random() * 2 - 1) * BOT_DETUNE_CENTS : 0;
    playCue(cue.id, {
      gain: cue.gain,
      rate: cue.rate,
      detuneCents,
      repeat: cue.repeat,
      ducks: cue.ducks,
    });
    if (cue.haptic) haptic(cue.haptic);
  };

  const armCountdowns = () => {
    clear(tickTimers);
    const { view, clock } = store.getState();
    if (!clock) return;
    // `activeLeft` takes a UI thread time: JS time less the calibrated offset.
    for (const tick of countdownsFor(view, clock, now() - clock.offsetMs)) {
      if (firedTicks.has(tick.key)) continue;
      later(tickTimers, tick.delayMs, () => {
        firedTicks.add(tick.key);
        playCue(tick.id);
        haptic('tick');
      });
    }
  };

  const unsubscribeRunner = runner.subscribe((batch) => {
    const publishAt = now();
    if (batch.generation !== generation) {
      generation = batch.generation;
      clear(cueTimers);
      clear(tickTimers);
      firedTicks.clear();
      fuseOff();
      // A new match on this screen brings the match loop back after the last one ended.
      restartMatchMusic();
    }
    for (const cue of cuesFor(batch)) {
      const target = publishAt + cue.delayMs;
      later(cueTimers, cue.delayMs, () => {
        // A stale one shot sound is worse than silence (AC-3), so it drops. Cues that change
        // state run however late: the fuse ops, and the match end that fades the loop (AC-9),
        // or the fuse and the match music would play on under the result screen.
        if (cue.kind === 'sound' && now() - target > LATE_DROP_MS) {
          if (endsMatch(cue)) endMatchMusic();
          return;
        }
        fire(cue);
      });
    }
  });

  const unwatchStore = store.subscribe((state, prev) => {
    const paused = state.clock?.pausedAtMs != null;
    const wasPaused = prev.clock?.pausedAtMs != null;
    if (paused && !wasPaused) {
      // AC-3, AC-8: a pause drops pending cues for good and stops the fuse.
      clear(cueTimers);
      fuseOff();
    } else if (!paused && wasPaused) {
      fuseRestart();
    }

    // Spec 0009 AC-14: "Too slow" is a store change, not an event.
    const slam = state.slam;
    const was = prev.slam;
    if (slam?.mine === 'late' && (was?.opensAt !== slam.opensAt || was.mine !== 'late')) {
      playCue('slam.thud');
      haptic('light');
    }

    const v = state.view;
    const pv = prev.view;
    if (
      state.clock !== prev.clock ||
      v?.turn.deadline !== pv?.turn.deadline ||
      v?.current !== pv?.current ||
      v?.bomb?.holder !== pv?.bomb?.holder ||
      v?.bomb?.explodesAt !== pv?.bomb?.explodesAt ||
      v?.phase !== pv?.phase
    ) {
      armCountdowns();
    }
  });

  // AC-1: sound back on restarts the fuse if the bomb is still lit (the audio service already
  // stops every voice and the loop when it goes off).
  const unwatchPrefs = settingsStore.subscribe((state, prev) => {
    if (state.soundOn && !prev.soundOn) fuseRestart();
    else if (!state.soundOn && prev.soundOn) fuseGain = null;
  });

  armCountdowns();

  return () => {
    unsubscribeRunner();
    unwatchStore();
    unwatchPrefs();
    clear(cueTimers);
    clear(tickTimers);
    fuseOff();
  };
}
