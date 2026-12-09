// The ad pacing record (spec 0018, Data model sketch): sessions, the last move to background or
// active, the last ad shown and the finished matches since it. Saved under the MMKV key
// `ads.v1`. Only the ads service and the dev ads screen write it.

import { useStore } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { createStore } from 'zustand/vanilla';

import { kvStorage } from './persist';

export interface AdRecord {
  /** AC-2: cold launches, plus returns after `SESSION_GAP_MS` or more in the background. */
  sessions: number;
  /** Epoch ms of the last move to background or active; null before the first launch. */
  lastActiveAt: number | null;
  /** Epoch ms of the last ad shown, forced or rewarded. */
  lastAdAt: number | null;
  /** Finished non tutorial matches since the last ad (AC-5). */
  matchesSinceAd: number;
}

export interface AdState extends AdRecord {
  /** A cold launch: always a new session (AC-2). */
  noteLaunch: (now: number) => void;
  /** The app became active: a new session after `SESSION_GAP_MS` or more away. */
  noteActive: (now: number) => void;
  noteBackground: (now: number) => void;
  /** Any ad opened (AC-4, AC-6). */
  noteAdShown: (now: number) => void;
  /** A non tutorial match finished (AC-5). */
  noteMatchFinished: () => void;
  /** Dev only (`/dev/ads`, AC-17): set pacing fields directly. */
  setForDev: (patch: Partial<AdRecord>) => void;
}

export const AD_KEY = 'ads.v1';
export const AD_VERSION = 1;
/** AC-2: 30 minutes in the background starts a new session. */
export const SESSION_GAP_MS = 30 * 60 * 1000;

export const defaultAds: AdRecord = {
  sessions: 0,
  lastActiveAt: null,
  lastAdAt: null,
  matchesSinceAd: 0,
};

function whole(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
}

function time(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

/** Keeps only well formed fields from a stored record; the rest fall back to defaults. */
export function sanitizeAds(stored: unknown): AdRecord {
  const record = (typeof stored === 'object' && stored !== null ? stored : {}) as Record<
    string,
    unknown
  >;
  return {
    sessions: whole(record.sessions),
    lastActiveAt: time(record.lastActiveAt),
    lastAdAt: time(record.lastAdAt),
    matchesSinceAd: whole(record.matchesSinceAd),
  };
}

export const adStore = createStore<AdState>()(
  persist(
    (set, get) => ({
      ...defaultAds,
      noteLaunch: (now) => set({ sessions: get().sessions + 1, lastActiveAt: time(now) }),
      noteActive: (now) => {
        const { lastActiveAt, sessions } = get();
        // A missing record (first launch is counted by `noteLaunch`) or a long break: new session.
        // A clock that went back counts as no gap.
        const away = lastActiveAt === null ? 0 : now - lastActiveAt;
        set({
          sessions: away >= SESSION_GAP_MS ? sessions + 1 : sessions,
          lastActiveAt: time(now),
        });
      },
      noteBackground: (now) => set({ lastActiveAt: time(now) }),
      noteAdShown: (now) => set({ lastAdAt: time(now), matchesSinceAd: 0 }),
      noteMatchFinished: () => set({ matchesSinceAd: get().matchesSinceAd + 1 }),
      setForDev: (patch) => set(sanitizeAds({ ...recordOf(get()), ...patch })),
    }),
    {
      name: AD_KEY,
      version: AD_VERSION,
      storage: createJSONStorage(() => kvStorage),
      partialize: (s): AdRecord => recordOf(s),
      // An older version: keep what is valid, default the rest.
      migrate: (persisted) => sanitizeAds(persisted),
      // Same version but a missing or broken field: default it too.
      merge: (persisted, current) =>
        persisted === undefined ? current : { ...current, ...sanitizeAds(persisted) },
    },
  ),
);

function recordOf(s: AdRecord): AdRecord {
  return {
    sessions: s.sessions,
    lastActiveAt: s.lastActiveAt,
    lastAdAt: s.lastAdAt,
    matchesSinceAd: s.matchesSinceAd,
  };
}

export function useAds<T>(selector: (state: AdState) => T): T {
  return useStore(adStore, selector);
}
