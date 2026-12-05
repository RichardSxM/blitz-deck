// The one interface both audio backends implement (spec 0012, AC-16). Backends know nothing of
// prefs, gaps or Sentry: `index.ts` owns those, so the two stay small and in step.

import type { CueId } from './cues';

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
  /** Sets the session (ambient, mix with others) and opens the output. Throws on failure. */
  start(): Promise<void>;
  /** Loads one cue. Rejects if the asset fails to decode; that cue stays silent. */
  load(id: CueId, asset: number): Promise<void>;
  /** True once `load` resolved for this cue. */
  isLoaded(id: CueId): boolean;
  /** Plays a one shot. A cue that is not loaded is a no-op. */
  play(id: CueId, options: PlayOptions): void;
  /** Stops every playing one shot voice (not the loop). */
  stopAll(): void;
  /** Starts the one SFX loop (`bomb.fuse`), replacing a running one. */
  startLoop(id: CueId, gain: number): void;
  setLoopGain(gain: number): void;
  stopLoop(): void;
  suspend(): Promise<void>;
  resume(): Promise<void>;
}
