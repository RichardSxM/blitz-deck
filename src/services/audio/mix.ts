// The mix constants (spec 0012, Data model sketch). Not design tokens: nothing on screen draws
// them. Times are milliseconds, gains are linear (1 is full volume).

/** A bot's routine cues sit back about 6 dB (AC-5). */
export const BOT_GAIN = 0.5;
/** A bot cue is detuned at random within this many cents either way (AC-5). */
export const BOT_DETUNE_CENTS = 50;
/** The music bus level under the SFX. */
export const MUSIC_BUS_GAIN = 0.5;
/** Ducking for big moments (AC-12). */
export const DUCK_GAIN = 0.4;
export const DUCK_ATTACK_MS = 30;
export const DUCK_HOLD_MS = 600;
export const DUCK_RELEASE_MS = 400;
/** The music bus multiplier while a screen reader is on (AC-13). */
export const READER_MUSIC_GAIN = 0.3;
/** Music scene changes and fades (AC-1, AC-9). */
export const CROSSFADE_MS = 800;
export const MATCH_END_FADE_MS = 300;
export const MUSIC_TOGGLE_FADE_MS = 200;
/** Chain links rise a semitone each, capped at an octave (AC-4). */
export const PITCH_MAX_SEMITONES = 12;
/** At most this many SFX voices at once; the oldest is dropped. */
export const VOICE_CAP = 16;
/** The same cue again within this gap is dropped, except chain links. */
export const SAME_CUE_GAP_MS = 40;
/** A weaker or equal haptic within this gap of the last one is dropped (AC-6). */
export const HAPTIC_GAP_MS = 60;
/** A cue more than this late is dropped (AC-3). */
export const LATE_DROP_MS = 250;
/** With nothing to play, the audio context suspends after this long (AC-14). */
export const IDLE_SUSPEND_MS = 3000;
/** The Expo Go backend keeps this many players for rapid cues (AC-16). */
export const GO_POOL_SIZE = 3;

/** Playback rate for chain link `k` (0 based): one semitone per link, capped (AC-4). */
export function chainRate(k: number): number {
  return Math.pow(2, Math.min(Math.max(k, 0), PITCH_MAX_SEMITONES) / 12);
}

/** A detune in cents as a playback rate multiplier (for the backend that has no detune). */
export function centsToRate(cents: number): number {
  return Math.pow(2, cents / 1200);
}
