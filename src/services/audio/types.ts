// The one interface both audio backends implement (spec 0012, AC-16). Backends know nothing of
// prefs, gaps, scenes or Sentry: `index.ts` and `music.ts` own those, so the two stay small and
// in step.

import type { CueId, MusicId } from './cues';

export type BackendName = 'webaudio' | 'expoaudio' | 'none';

export interface PlayOptions {
  /** Linear gain, 1 is full. */
  gain: number;
  /** Playback rate; above 1 is higher and faster. */
  rate: number;
  /** Detune in cents (a bot's random offset). */
  detuneCents: number;
}

export interface AudioEngine {
  readonly name: Exclude<BackendName, 'none'>;
  /** Whether the music bus can duck under big moments (AC-12): Web Audio yes, expo-audio no. */
  readonly canDuck: boolean;
  /** Sets the session (ambient, mix with others) and opens the output. Throws on failure. */
  start(): Promise<void>;
  /** Loads one cue. Rejects if the asset fails to decode; that cue stays silent. */
  load(id: CueId, asset: number): Promise<void>;
  /** True once `load` resolved for this cue. */
  isLoaded(id: CueId): boolean;
  /** Plays a one shot. A cue that is not loaded is a no-op. */
  play(id: CueId, options: PlayOptions): void;
  /** Stops every playing one shot voice (not the loop, not the music). */
  stopAll(): void;
  /** Starts the one SFX loop (`bomb.fuse`), replacing a running one. */
  startLoop(id: CueId, gain: number): void;
  setLoopGain(gain: number): void;
  stopLoop(): void;

  /** Loads one music loop. Rejects if it fails to decode; that loop stays silent. */
  loadMusic(id: MusicId, asset: number): Promise<void>;
  isMusicLoaded(id: MusicId): boolean;
  /**
   * Crossfades to the loop `id` over `fadeMs`: the current loop fades out and stops, the new one
   * fades in from silence. `null`, or a loop that is not loaded, only fades the current one out.
   * The same loop again is a no-op.
   */
  playMusic(id: MusicId | null, fadeMs: number): void;
  /** The loop playing or fading in, null when none. */
  currentMusic(): MusicId | null;
  /** Moves the music bus to `gain` over `rampMs` (0 sets it at once). */
  setMusicGain(gain: number, rampMs: number): void;

  /** Pauses all output (background, interruption, idle). */
  suspend(): Promise<void>;
  resume(): Promise<void>;
  /** iOS interruptions (a call, an alarm): `began` true then false. Returns the unsubscribe. */
  onInterruption(fn: (began: boolean) => void): () => void;
}
