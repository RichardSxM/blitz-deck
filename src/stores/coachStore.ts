// The live coach state (spec 0013, Data model sketch): memory only, written by the tutorial
// director, read by the bubble, the spotlight and the panels. Never persisted.

import { useStore } from 'zustand';
import { createStore, type StoreApi } from 'zustand/vanilla';

import type { DrillId } from '@/match/tutorial/constants';
import type { AwardResult } from '@/stores/profileStore';

export type CoachPanel = 'none' | 'skipConfirm' | 'drillDone' | 'fail';
export type CoachMode = 'first' | 'replay';

export interface CoachState {
  mode: CoachMode;
  drill: DrillId | null;
  /** Scene index in the drill. */
  scene: number;
  /** Step index in the scene. */
  step: number;
  /** The step's id, for breadcrumbs. */
  stepId: string | null;
  /** The line showing: the current step's, or the last one when the step has none. */
  line: string | null;
  /** True while a watch step keeps the previous line (shown dimmed). */
  lineDim: boolean;
  target: string | null;
  /** The spotlight key while you aim a power (a rival's chip), or null to keep `target`. */
  aimTarget: string | null;
  /** The bubble's Next shows (a `'next'` goal). */
  showNext: boolean;
  panel: CoachPanel;
  /** A blocked input's nudge, until the next step shows. */
  nudge: string | null;
  /** Counts nudges, so the same line shown twice still re-announces and re-animates. */
  nudgeKey: number;
  /** The drill done card's line. */
  doneLine: string | null;
  /** The drill done card ends the first run (its Next starts the real match). */
  lastDrill: boolean;
  /**
   * Spec 0015 AC-7: the first run's reward, set when the last drill finishes, for the last done
   * card's XP bar and unlock card. Null on replays, after a skip, or when already rewarded.
   */
  tutorialAward: AwardResult | null;
}

export const initialCoachState: CoachState = {
  mode: 'first',
  drill: null,
  scene: 0,
  step: 0,
  stepId: null,
  line: null,
  lineDim: false,
  target: null,
  aimTarget: null,
  showNext: false,
  panel: 'none',
  nudge: null,
  nudgeKey: 0,
  doneLine: null,
  lastDrill: false,
  tutorialAward: null,
};

export type CoachStoreApi = StoreApi<CoachState>;

export function createCoachStore(): CoachStoreApi {
  return createStore<CoachState>(() => ({ ...initialCoachState }));
}

/** The one coach store the `/tutorial` route's director writes. */
export const coachStore = createCoachStore();

export function useCoach<T>(selector: (state: CoachState) => T): T {
  return useStore(coachStore, selector);
}
