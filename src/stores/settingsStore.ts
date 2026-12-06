// The audio prefs store (spec 0012, AC-1, Data model sketch): three saved toggles, all on by
// default, under the MMKV key `prefs.audio`. Settings (#15) builds its screen on this store.
// The audio service and haptics read it through `getState()` per call, and the audio service
// subscribes to it so a toggle takes effect at once (stops voices, fades music).

import { useStore } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { createStore } from 'zustand/vanilla';

import { kvStorage } from './persist';

export interface AudioPrefs {
  soundOn: boolean;
  musicOn: boolean;
  hapticsOn: boolean;
}

export interface SettingsState extends AudioPrefs {
  setSoundOn: (on: boolean) => void;
  setMusicOn: (on: boolean) => void;
  setHapticsOn: (on: boolean) => void;
}

export const PREFS_KEY = 'prefs.audio';
export const PREFS_VERSION = 1;

export const defaultAudioPrefs: AudioPrefs = { soundOn: true, musicOn: true, hapticsOn: true };

/** Keeps only well formed booleans from a stored record; the rest fall back to defaults. */
export function sanitizePrefs(stored: unknown): AudioPrefs {
  const record = (typeof stored === 'object' && stored !== null ? stored : {}) as Record<
    string,
    unknown
  >;
  const pick = (key: keyof AudioPrefs) =>
    typeof record[key] === 'boolean' ? (record[key] as boolean) : defaultAudioPrefs[key];
  return { soundOn: pick('soundOn'), musicOn: pick('musicOn'), hapticsOn: pick('hapticsOn') };
}

export const settingsStore = createStore<SettingsState>()(
  persist(
    (set) => ({
      ...defaultAudioPrefs,
      setSoundOn: (soundOn) => set({ soundOn }),
      setMusicOn: (musicOn) => set({ musicOn }),
      setHapticsOn: (hapticsOn) => set({ hapticsOn }),
    }),
    {
      name: PREFS_KEY,
      version: PREFS_VERSION,
      storage: createJSONStorage(() => kvStorage),
      partialize: (s): AudioPrefs => ({
        soundOn: s.soundOn,
        musicOn: s.musicOn,
        hapticsOn: s.hapticsOn,
      }),
      // An older version: keep what is valid, default the rest.
      migrate: (persisted) => sanitizePrefs(persisted),
      // Same version but a missing or broken field: default it too.
      merge: (persisted, current) =>
        persisted === undefined ? current : { ...current, ...sanitizePrefs(persisted) },
    },
  ),
);

export function useSettings<T>(selector: (state: SettingsState) => T): T {
  return useStore(settingsStore, selector);
}
