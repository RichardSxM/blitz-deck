// The privacy record (spec 0017, Data model sketch): the analytics answer, the consent version it
// was given for, when it was given, and the crash report switch. Saved under the MMKV key
// `privacy`. The record is the single source of truth: the analytics service and the Sentry gate
// read it through `getState()` on every call. The store holds no install ID (PostHog keeps its
// own random ID in its storage).

import { useStore } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { createStore } from 'zustand/vanilla';

import { kvStorage } from './persist';

export type AnalyticsAnswer = 'unanswered' | 'granted' | 'denied';

export interface PrivacyRecord {
  analytics: AnalyticsAnswer;
  /** The `CONSENT_VERSION` the answer was given for; `null` while unanswered. */
  consentVersion: number | null;
  /** Epoch ms of the last answer (card or toggle); `null` while unanswered. */
  answeredAt: number | null;
  crashReports: boolean;
}

export interface PrivacyState extends PrivacyRecord {
  answerAnalytics: (granted: boolean, version: number, at: number) => void;
  setCrashReports: (on: boolean) => void;
}

export const PRIVACY_KEY = 'privacy';
export const PRIVACY_VERSION = 1;

export const defaultPrivacy: PrivacyRecord = {
  analytics: 'unanswered',
  consentVersion: null,
  answeredAt: null,
  crashReports: true,
};

const ANSWERS: readonly AnalyticsAnswer[] = ['unanswered', 'granted', 'denied'];

function positiveInteger(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
}

function positiveFinite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

/** Keeps only well formed fields from a stored record; the rest fall back to defaults. */
export function sanitizePrivacy(stored: unknown): PrivacyRecord {
  const record = (typeof stored === 'object' && stored !== null ? stored : {}) as Record<
    string,
    unknown
  >;
  const analytics = ANSWERS.includes(record.analytics as AnalyticsAnswer)
    ? (record.analytics as AnalyticsAnswer)
    : 'unanswered';
  const answered = analytics !== 'unanswered';
  return {
    analytics,
    consentVersion: answered ? positiveInteger(record.consentVersion) : null,
    answeredAt: answered ? positiveFinite(record.answeredAt) : null,
    crashReports:
      typeof record.crashReports === 'boolean' ? record.crashReports : defaultPrivacy.crashReports,
  };
}

export const privacyStore = createStore<PrivacyState>()(
  persist(
    (set) => ({
      ...defaultPrivacy,
      answerAnalytics: (granted, version, at) =>
        set({
          analytics: granted ? 'granted' : 'denied',
          consentVersion: positiveInteger(version),
          answeredAt: positiveFinite(at),
        }),
      setCrashReports: (crashReports) => set({ crashReports }),
    }),
    {
      name: PRIVACY_KEY,
      version: PRIVACY_VERSION,
      storage: createJSONStorage(() => kvStorage),
      partialize: (s): PrivacyRecord => ({
        analytics: s.analytics,
        consentVersion: s.consentVersion,
        answeredAt: s.answeredAt,
        crashReports: s.crashReports,
      }),
      // An older version: keep what is valid, default the rest.
      migrate: (persisted) => sanitizePrivacy(persisted),
      // Same version but a missing or broken field: default it too.
      merge: (persisted, current) =>
        persisted === undefined ? current : { ...current, ...sanitizePrivacy(persisted) },
    },
  ),
);

export function usePrivacy<T>(selector: (state: PrivacyState) => T): T {
  return useStore(privacyStore, selector);
}
