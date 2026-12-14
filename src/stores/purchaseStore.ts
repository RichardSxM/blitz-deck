// The Remove ads entitlement (spec 0018, Data model sketch), saved under the MMKV key
// `purchase.v1`. Only the purchases service writes it (and the dev ads screen's clear). Only
// AC-10's guarded "not owned" answer turns `adsRemoved` off.

import { useStore } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { createStore } from 'zustand/vanilla';

import { kvStorage } from './persist';

export interface PurchaseRecord {
  adsRemoved: boolean;
  /** Epoch ms of the first purchase or restore. */
  purchasedAt: number | null;
  /** Epoch ms of the last clear store answer. */
  verifiedAt: number | null;
  /** Launch checks in a row that said "not owned" (AC-10). */
  notOwnedStreak: number;
}

export interface PurchaseState extends PurchaseRecord {
  /** Sets the entitlement on. Returns true only on the false to true change. */
  markOwned: (now: number) => boolean;
  /** AC-10: the guarded "not owned" answer. */
  markNotOwned: (now: number) => void;
  setNotOwnedStreak: (streak: number) => void;
  /** Dev only (`/dev/ads`): clear the entitlement. */
  clearForDev: () => void;
}

export const PURCHASE_KEY = 'purchase.v1';
export const PURCHASE_VERSION = 1;

export const defaultPurchase: PurchaseRecord = {
  adsRemoved: false,
  purchasedAt: null,
  verifiedAt: null,
  notOwnedStreak: 0,
};

function time(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

/** Keeps only well formed fields from a stored record; the rest fall back to defaults. */
export function sanitizePurchase(stored: unknown): PurchaseRecord {
  const record = (typeof stored === 'object' && stored !== null ? stored : {}) as Record<
    string,
    unknown
  >;
  const streak = record.notOwnedStreak;
  return {
    adsRemoved: typeof record.adsRemoved === 'boolean' ? record.adsRemoved : false,
    purchasedAt: time(record.purchasedAt),
    verifiedAt: time(record.verifiedAt),
    notOwnedStreak:
      typeof streak === 'number' && Number.isFinite(streak) && streak >= 0 ? Math.floor(streak) : 0,
  };
}

export const purchaseStore = createStore<PurchaseState>()(
  persist(
    (set, get) => ({
      ...defaultPurchase,
      markOwned: (now) => {
        const s = get();
        set({
          adsRemoved: true,
          purchasedAt: s.purchasedAt ?? time(now),
          verifiedAt: time(now),
          notOwnedStreak: 0,
        });
        return !s.adsRemoved;
      },
      markNotOwned: (now) => set({ adsRemoved: false, verifiedAt: time(now) }),
      setNotOwnedStreak: (streak) => set({ notOwnedStreak: Math.max(0, Math.floor(streak)) }),
      clearForDev: () => set({ ...defaultPurchase }),
    }),
    {
      name: PURCHASE_KEY,
      version: PURCHASE_VERSION,
      storage: createJSONStorage(() => kvStorage),
      partialize: (s): PurchaseRecord => ({
        adsRemoved: s.adsRemoved,
        purchasedAt: s.purchasedAt,
        verifiedAt: s.verifiedAt,
        notOwnedStreak: s.notOwnedStreak,
      }),
      // An older version: keep what is valid, default the rest.
      migrate: (persisted) => sanitizePurchase(persisted),
      // Same version but a missing or broken field: default it too.
      merge: (persisted, current) =>
        persisted === undefined ? current : { ...current, ...sanitizePurchase(persisted) },
    },
  ),
);

export function usePurchaseRecord<T>(selector: (state: PurchaseState) => T): T {
  return useStore(purchaseStore, selector);
}
