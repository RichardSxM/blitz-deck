// The audio service (spec 0012, AC-1, AC-15, AC-16): picks a backend, decodes every SFX at
// start, gates cues on the prefs, and never lets an audio error reach the UI. Music scenes,
// ducking and the context lifecycle live in `music.ts` (AC-9 to AC-14).
//
// Backend pick: outside Expo Go, try Web Audio (react-native-audio-api) through a lazy require;
// in Expo Go, or on any load or start failure, fall through to expo-audio, then to `none`.
// Each failure leaves one Sentry breadcrumb; the session sends at most one warning.

import Constants, { ExecutionEnvironment } from 'expo-constants';

import { addBreadcrumb, captureWarning } from '@/services/sentry';
import { settingsStore } from '@/stores/settingsStore';

import { CUE_IDS, cueEntry, type CueId } from './cues';
import { SAME_CUE_GAP_MS } from './mix';
import {
  attachMusic,
  duckMusic,
  muteMusicForAd,
  openMusicLoads,
  resetMusicForTests,
  wakeAudio,
} from './music';
import type { AudioEngine, BackendName } from './types';

export type { BackendName } from './types';
export { CUE_IDS, cueEntry, type CueId, type MusicId } from './cues';
export {
  duckMusic,
  endMatchMusic,
  musicScene,
  restartMatchMusic,
  setMusicScene,
  type MusicScene,
} from './music';

/** How many cues decode at once at start. */
const DECODE_BATCH = 8;

let engine: AudioEngine | null = null;
let name: BackendName = 'none';
let booting: Promise<void> | null = null;
let warned = false;
let unwatchPrefs: (() => void) | null = null;
const lastPlayed = new Map<CueId, number>();
/** The SFX loop's gain as last asked for; while ducked for an ad it is saved, not applied. */
let loopGain = 1;
/** Spec 0018 AC-5: an ad is on screen, so the loop, the cues and the music are silent. */
let adDucked = false;
const listeners = new Set<() => void>();

function warnOnce() {
  if (warned) return;
  warned = true;
  captureWarning('audio.unavailable');
}

function fail(where: string, error: unknown, extra: Record<string, unknown> = {}) {
  addBreadcrumb('audio', where, { ...extra, error: String(error) });
}

async function tryBackend(
  backend: Exclude<BackendName, 'none'>,
  create: () => AudioEngine,
): Promise<AudioEngine | null> {
  try {
    const candidate = create();
    await candidate.start();
    return candidate;
  } catch (error) {
    fail('engine', error, { backend });
    warnOnce();
    return null;
  }
}

function isExpoGo(): boolean {
  return Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
}

/* eslint-disable @typescript-eslint/no-require-imports -- AC-16: the backends load lazily, so a missing native module never throws at import. */
async function pickEngine(): Promise<AudioEngine | null> {
  if (!isExpoGo()) {
    const web = await tryBackend('webaudio', () =>
      (require('./webAudio') as typeof import('./webAudio')).createWebAudioEngine(),
    );
    if (web) return web;
  }
  return tryBackend('expoaudio', () =>
    (require('./expoAudio') as typeof import('./expoAudio')).createExpoAudioEngine(),
  );
}
/* eslint-enable @typescript-eslint/no-require-imports */

async function decodeAll(target: AudioEngine) {
  for (let i = 0; i < CUE_IDS.length; i += DECODE_BATCH) {
    await Promise.all(
      CUE_IDS.slice(i, i + DECODE_BATCH).map((id) =>
        target.load(id, cueEntry(id).asset).catch((error: unknown) => fail(id, error)),
      ),
    );
  }
}

function watchPrefs() {
  unwatchPrefs?.();
  unwatchPrefs = settingsStore.subscribe((state, prev) => {
    // AC-1: sound off stops every playing voice, stingers and the fuse loop included.
    if (prev.soundOn && !state.soundOn) {
      try {
        engine?.stopAll();
        engine?.stopLoop();
      } catch (error) {
        fail('stop', error);
      }
    }
  });
}

async function boot() {
  engine = await pickEngine();
  name = engine?.name ?? 'none';
  for (const fn of listeners) fn();
  if (!engine) return;
  watchPrefs();
  attachMusic(engine);
  await decodeAll(engine);
  // AC-20: the loops decode after the SFX, so a UI tap is never stuck behind a long decode.
  openMusicLoads();
}

/**
 * Starts audio once per app: picks the backend, sets the session, decodes every SFX.
 * Always resolves, even when every backend fails (then every cue is a no-op).
 */
export function startAudio(): Promise<void> {
  booting ??= boot().catch((error: unknown) => {
    fail('engine', error);
    warnOnce();
    engine = null;
    name = 'none';
  });
  return booting;
}

/** The active backend: `none` before start, or after every backend failed. */
export function backendName(): BackendName {
  return name;
}

/** Calls `fn` when the backend settles. Returns an unsubscribe. */
export function subscribeBackend(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export interface CueOptions {
  gain?: number;
  rate?: number;
  detuneCents?: number;
  /** Chain links repeat on purpose, so they skip the same cue gap. */
  repeat?: boolean;
  /** A big moment: the music ducks under it (AC-12). */
  ducks?: boolean;
}

/**
 * Plays one cue now. A no-op when sound is off, the backend is `none`, the cue has not loaded,
 * or the same cue played within SAME_CUE_GAP_MS (unless `repeat`). Wakes an idle context, and
 * ducks the music when `ducks`.
 */
export function playCue(id: CueId, options: CueOptions = {}, now = performance.now()): void {
  if (!engine || adDucked || !settingsStore.getState().soundOn) return;
  const last = lastPlayed.get(id);
  if (!options.repeat && last !== undefined && now - last < SAME_CUE_GAP_MS) return;
  lastPlayed.set(id, now);
  try {
    wakeAudio();
    if (options.ducks) duckMusic();
    engine.play(id, {
      gain: options.gain ?? 1,
      rate: options.rate ?? 1,
      detuneCents: options.detuneCents ?? 0,
    });
  } catch (error) {
    fail(id, error);
  }
}

/** Starts the SFX loop (`bomb.fuse`). A no-op while sound is off. */
export function startLoop(id: CueId, gain: number): void {
  loopGain = gain;
  if (!engine || !settingsStore.getState().soundOn) return;
  try {
    wakeAudio();
    engine.startLoop(id, adDucked ? 0 : gain);
  } catch (error) {
    fail(id, error);
  }
}

export function setLoopGain(gain: number): void {
  loopGain = gain;
  // While ducked, the new gain is saved and applied by `unduck()`.
  if (adDucked) return;
  try {
    engine?.setLoopGain(gain);
  } catch (error) {
    fail('loop', error);
  }
}

export function stopLoop(): void {
  try {
    engine?.stopLoop();
  } catch (error) {
    fail('loop', error);
  }
}

/**
 * Spec 0018 AC-5: an ad opened. Saves the loop gain, silences the loop, the cues and the music.
 * Calling it again while ducked does nothing.
 */
export function duck(): void {
  if (adDucked) return;
  adDucked = true;
  try {
    engine?.setLoopGain(0);
  } catch (error) {
    fail('loop', error);
  }
  muteMusicForAd(true);
}

/** Spec 0018 AC-5: the ad closed or failed. Puts the saved loop gain and the music back. */
export function unduck(): void {
  if (!adDucked) return;
  adDucked = false;
  try {
    engine?.setLoopGain(loopGain);
  } catch (error) {
    fail('loop', error);
  }
  muteMusicForAd(false);
}

/** Test only: forget the engine and every session flag. */
export function resetAudioForTests(): void {
  resetMusicForTests();
  unwatchPrefs?.();
  unwatchPrefs = null;
  engine = null;
  name = 'none';
  booting = null;
  warned = false;
  loopGain = 1;
  adDucked = false;
  lastPlayed.clear();
  listeners.clear();
}
