// Tutorial progress (spec 0013 AC-10, Data model sketch): one record under the MMKV key
// `tutorial.progress`, so Play knows whether to open the tutorial and where to resume. Only the
// first run's director and Skip write it; replays never do.

import { useStore } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { createStore } from 'zustand/vanilla';

import {
  drillAfter,
  isDrillId,
  TUTORIAL_SCRIPT_VERSION,
  type DrillId,
} from '@/match/tutorial/constants';

import { kvStorage } from './persist';

export type TutorialStatus = 'new' | 'inProgress' | 'done';
export type TutorialOutcome = 'finished' | 'skipped';

export interface TutorialProgress {
  status: TutorialStatus;
  /** Non null exactly when `inProgress`. */
  nextDrill: DrillId | null;
  /** Non null exactly when `done`. */
  outcome: TutorialOutcome | null;
  scriptVersion: number;
}

export interface TutorialState extends TutorialProgress {
  /** A first run's drill started: `inProgress` at that drill. */
  startDrill: (id: DrillId) => void;
  /** A first run's drill finished: on to the next one, or `done` after the last. */
  finishDrill: (id: DrillId) => void;
  /** Skip confirmed: `done`, skipped. */
  skip: () => void;
  /** Dev only (the design gallery's Reset tutorial button). */
  reset: () => void;
}

export const PROGRESS_KEY = 'tutorial.progress';
export const PROGRESS_VERSION = 1;

export const defaultProgress: TutorialProgress = {
  status: 'new',
  nextDrill: null,
  outcome: null,
  scriptVersion: TUTORIAL_SCRIPT_VERSION,
};

const isOutcome = (v: unknown): v is TutorialOutcome => v === 'finished' || v === 'skipped';

/**
 * A stored record, cleaned (spec 0013 AC-10): anything broken gives the default `new` record,
 * except that a valid `done` keeps `done` (with `finished` when its outcome is broken), and an
 * `inProgress` record from another script version restarts at `basics`.
 */
export function sanitizeProgress(stored: unknown): TutorialProgress {
  if (typeof stored !== 'object' || stored === null) return { ...defaultProgress };
  const r = stored as Record<string, unknown>;
  if (r.status === 'done') {
    return {
      status: 'done',
      nextDrill: null,
      outcome: isOutcome(r.outcome) ? r.outcome : 'finished',
      scriptVersion:
        typeof r.scriptVersion === 'number' && Number.isInteger(r.scriptVersion)
          ? r.scriptVersion
          : TUTORIAL_SCRIPT_VERSION,
    };
  }
  if (r.status === 'inProgress') {
    if (!isDrillId(r.nextDrill) || r.outcome !== null) return { ...defaultProgress };
    if (r.scriptVersion !== TUTORIAL_SCRIPT_VERSION) {
      return {
        status: 'inProgress',
        nextDrill: 'basics',
        outcome: null,
        scriptVersion: TUTORIAL_SCRIPT_VERSION,
      };
    }
    return {
      status: 'inProgress',
      nextDrill: r.nextDrill,
      outcome: null,
      scriptVersion: TUTORIAL_SCRIPT_VERSION,
    };
  }
  // `new`, or anything broken: the default record.
  return { ...defaultProgress };
}

export const tutorialStore = createStore<TutorialState>()(
  persist(
    (set, get) => ({
      ...defaultProgress,
      startDrill: (id) => {
        if (get().status === 'done') return;
        set({
          status: 'inProgress',
          nextDrill: id,
          outcome: null,
          scriptVersion: TUTORIAL_SCRIPT_VERSION,
        });
      },
      finishDrill: (id) => {
        if (get().status === 'done') return;
        const next = drillAfter(id);
        set(
          next === null
            ? {
                status: 'done',
                nextDrill: null,
                outcome: 'finished',
                scriptVersion: TUTORIAL_SCRIPT_VERSION,
              }
            : {
                status: 'inProgress',
                nextDrill: next,
                outcome: null,
                scriptVersion: TUTORIAL_SCRIPT_VERSION,
              },
        );
      },
      skip: () => {
        if (get().status === 'done') return;
        set({
          status: 'done',
          nextDrill: null,
          outcome: 'skipped',
          scriptVersion: TUTORIAL_SCRIPT_VERSION,
        });
      },
      reset: () => set({ ...defaultProgress }),
    }),
    {
      name: PROGRESS_KEY,
      version: PROGRESS_VERSION,
      storage: createJSONStorage(() => kvStorage),
      partialize: (s): TutorialProgress => ({
        status: s.status,
        nextDrill: s.nextDrill,
        outcome: s.outcome,
        scriptVersion: s.scriptVersion,
      }),
      migrate: (persisted) => sanitizeProgress(persisted),
      merge: (persisted, current) =>
        persisted === undefined ? current : { ...current, ...sanitizeProgress(persisted) },
    },
  ),
);

/** Where a first run starts: the saved drill, else the first one. */
export function firstRunDrill(p: TutorialProgress): DrillId {
  return p.status === 'inProgress' && p.nextDrill !== null ? p.nextDrill : 'basics';
}

export function useTutorialProgress<T>(selector: (state: TutorialState) => T): T {
  return useStore(tutorialStore, selector);
}
