// Music and the audio context lifecycle (spec 0012, AC-9, AC-10, AC-12 to AC-14).
//
// Scenes: `menu` loops on Home, setup and the picker, `match` on the match screen. A scene
// change crossfades. At `matchOver` the match loop fades out (the stinger is an SFX the director
// plays); the next match, or leaving for the menu, brings a loop back.
//
// A loop is held (none plays) while music is off, another app plays audio (checked at launch,
// on every return to the foreground, and before any loop starts), or the app is in the
// background. The music bus is MUSIC_BUS_GAIN, times READER_MUSIC_GAIN while a screen reader
// is on, times DUCK_GAIN during a big moment.
//
// The context suspends for three reasons, and resumes once none is left: the app is in the
// background, an iOS interruption began, or it sat idle (no music, no match screen) for
// IDLE_SUSPEND_MS. The next cue wakes it from idle.

import { AppState, type AppStateStatus } from 'react-native';

import { isOtherAudioPlaying } from '@/services/otherAudio';
import { onScreenReaderChange } from '@/services/screenReader';
import { addBreadcrumb } from '@/services/sentry';
import { settingsStore } from '@/stores/settingsStore';

import { musicAsset, type MusicId } from './cues';
import {
  CROSSFADE_MS,
  DUCK_ATTACK_MS,
  DUCK_GAIN,
  DUCK_HOLD_MS,
  DUCK_RELEASE_MS,
  IDLE_SUSPEND_MS,
  MATCH_END_FADE_MS,
  MUSIC_BUS_GAIN,
  MUSIC_TOGGLE_FADE_MS,
  READER_MUSIC_GAIN,
} from './mix';
import type { AudioEngine } from './types';

export type MusicScene = 'menu' | 'match' | 'none';
type Hold = 'background' | 'interruption' | 'idle';

let engine: AudioEngine | null = null;
let scene: MusicScene = 'none';
let matchEnded = false;
let otherAudio = false;
let reader = false;
let ducked = false;
/** Spec 0018 AC-5: an ad is on screen, so the music bus is silent. */
let adMuted = false;
let loadsOpen = false;
const loading = new Set<MusicId>();
const holds = new Set<Hold>();
let suspended = false;
let contextOp: Promise<void> = Promise.resolve();
let duckTimer: ReturnType<typeof setTimeout> | null = null;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
let detach: (() => void)[] = [];

function fail(where: string, error: unknown) {
  addBreadcrumb('audio', where, { error: String(error) });
}

function guard(where: string, fn: () => void) {
  try {
    fn();
  } catch (error) {
    fail(where, error);
  }
}

// ---------------------------------------------------------------------------
// The context: suspended while any hold is in place. Calls are chained, so a quick suspend then
// resume never races.

function syncContext() {
  const target = engine;
  if (!target) return;
  const want = holds.size > 0;
  if (want === suspended) return;
  suspended = want;
  contextOp = contextOp
    .then(() => (want ? target.suspend() : target.resume()))
    .catch((error: unknown) => {
      fail('context', error);
      // A refused resume (iOS still holds the session) leaves the context suspended. Mark it so,
      // unless a newer call already moved on, so the next cue or foreground tries again.
      if (!want && engine === target && !suspended) suspended = true;
    });
}

function hold(reason: Hold) {
  holds.add(reason);
  syncContext();
}

function release(reason: Hold) {
  holds.delete(reason);
  syncContext();
}

/** Idle (AC-14): with no music and no match screen, suspend after IDLE_SUSPEND_MS. */
function rearmIdle() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = null;
  if (!engine || scene === 'match' || engine.currentMusic() !== null) return;
  idleTimer = setTimeout(() => {
    idleTimer = null;
    hold('idle');
  }, IDLE_SUSPEND_MS);
}

/** A cue is about to play: leave idle and start the idle countdown again. */
export function wakeAudio(): void {
  if (!engine) return;
  release('idle');
  rearmIdle();
}

// ---------------------------------------------------------------------------
// The music.

function busGain(): number {
  if (adMuted) return 0;
  return MUSIC_BUS_GAIN * (reader ? READER_MUSIC_GAIN : 1) * (ducked ? DUCK_GAIN : 1);
}

function setBus(rampMs: number) {
  const target = engine;
  if (target) guard('music', () => target.setMusicGain(busGain(), rampMs));
}

function sceneLoop(): MusicId | null {
  if (!settingsStore.getState().musicOn || holds.has('background')) return null;
  if (scene === 'menu') return 'music.menu';
  if (scene === 'match' && !matchEnded) return 'music.match';
  return null;
}

/**
 * Brings the music in line with the scene and the holds. Other audio is checked again before
 * any loop starts, and always when `recheck` (launch, foreground).
 */
function apply(fadeMs: number, recheck = false) {
  const target = engine;
  if (!target) return;
  let want = sceneLoop();
  const current = target.currentMusic();
  if (want !== null && (recheck || want !== current)) otherAudio = isOtherAudioPlaying();
  if (otherAudio) want = null;
  if (want !== null && want !== current) release('idle');
  if (want !== current) guard('music', () => target.playMusic(want, fadeMs));
  rearmIdle();
}

function loadMusic(id: MusicId) {
  const target = engine;
  if (!target || !loadsOpen || loading.has(id) || target.isMusicLoaded(id)) return;
  loading.add(id);
  target
    .loadMusic(id, musicAsset(id))
    .then(() => apply(CROSSFADE_MS))
    .catch((error: unknown) => {
      // Forget the failed load, so the next scene change tries this loop again.
      loading.delete(id);
      fail(id, error);
    });
}

/** Decodes what the scene needs: the menu loop first, and the match loop once setup is open. */
function loadForScene() {
  loadMusic('music.menu');
  // Setup lives on Home, so the menu scene means setup is open (AC-20).
  if (scene !== 'none') loadMusic('music.match');
}

/** Sets the music scene (called on screen focus by `useMusicScene`). */
export function setMusicScene(next: MusicScene): void {
  if (next === scene) return;
  scene = next;
  matchEnded = false;
  loadForScene();
  apply(CROSSFADE_MS);
}

/** `matchOver` (AC-9): the match loop fades out; the director plays the stinger. */
export function endMatchMusic(): void {
  matchEnded = true;
  apply(MATCH_END_FADE_MS);
}

/** A new match on the match screen: bring the match loop back if the last one ended. */
export function restartMatchMusic(): void {
  if (!matchEnded) return;
  matchEnded = false;
  apply(CROSSFADE_MS);
}

/** A big moment (AC-12): duck the music, or extend the hold of a duck already in place. */
export function duckMusic(): void {
  if (!engine?.canDuck || engine.currentMusic() === null) return;
  if (!ducked) {
    ducked = true;
    setBus(DUCK_ATTACK_MS);
  }
  if (duckTimer) clearTimeout(duckTimer);
  duckTimer = setTimeout(() => {
    duckTimer = null;
    ducked = false;
    setBus(DUCK_RELEASE_MS);
  }, DUCK_ATTACK_MS + DUCK_HOLD_MS);
}

/** Spec 0018 AC-5: silence the music bus while an ad shows, and bring it back after. */
export function muteMusicForAd(on: boolean): void {
  if (adMuted === on) return;
  adMuted = on;
  setBus(on ? 0 : MUSIC_TOGGLE_FADE_MS);
}

export function musicScene(): MusicScene {
  return scene;
}

// ---------------------------------------------------------------------------
// Wiring.

function onAppState(state: AppStateStatus) {
  if (state === 'background') {
    hold('background');
  } else if (state === 'active') {
    // AC-14: resume, check other audio again (AC-10), bring the scene loop back. iOS does not
    // always send an interruption's `ended` (it can end while the app is suspended), so being
    // active again also ends the interruption hold; a resume iOS still refuses is retried.
    holds.delete('interruption');
    release('background');
    apply(MUSIC_TOGGLE_FADE_MS, true);
  }
}

/** Wires music and the lifecycle to a started engine. `index.ts` calls it once per session. */
export function attachMusic(target: AudioEngine): void {
  engine = target;
  setBus(0);
  const prefs = settingsStore.subscribe((state, prev) => {
    if (state.musicOn !== prev.musicOn) apply(MUSIC_TOGGLE_FADE_MS);
  });
  const readerOff = onScreenReaderChange((on) => {
    reader = on;
    setBus(MUSIC_TOGGLE_FADE_MS);
  });
  const app = AppState.addEventListener('change', onAppState);
  const interruption = target.onInterruption((began) => {
    if (began) hold('interruption');
    else {
      release('interruption');
      apply(MUSIC_TOGGLE_FADE_MS, true);
    }
  });
  detach = [prefs, readerOff, () => app.remove(), interruption];
  if (AppState.currentState === 'background') hold('background');
  // Launch (AC-10): check other audio now.
  otherAudio = isOtherAudioPlaying();
  rearmIdle();
}

/** SFX are decoded: start decoding the loops this scene needs (AC-20). */
export function openMusicLoads(): void {
  loadsOpen = true;
  loadForScene();
}

/** Test only: forget the engine and every flag. */
export function resetMusicForTests(): void {
  for (const off of detach) off();
  detach = [];
  if (duckTimer) clearTimeout(duckTimer);
  if (idleTimer) clearTimeout(idleTimer);
  duckTimer = idleTimer = null;
  engine = null;
  scene = 'none';
  matchEnded = otherAudio = reader = ducked = adMuted = loadsOpen = suspended = false;
  loading.clear();
  holds.clear();
  contextOp = Promise.resolve();
}
