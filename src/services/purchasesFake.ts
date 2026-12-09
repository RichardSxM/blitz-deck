// Spec 0018 AC-17: the fake store for Expo Go, the e2e build and Jest. It lists `remove_ads` at
// "$2.99". A purchase opens `fakeStoreSheet`, which `FakeStoreHost` (mounted in the root
// layout) draws with Buy, Pending (approved after 5 s through the listener) and Cancel. Restore
// and the launch check answer from an "owned" flag held in memory, so a reload loses it, like
// Expo Go's memory storage. Never used in production.

import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

import {
  REMOVE_ADS_ID,
  type PurchaseUpdate,
  type PurchasesAdapter,
  type StorePurchase,
} from './purchasesPort';

export const FAKE_PRICE = '$2.99';
/** AC-17: a pending fake purchase is approved this long after. */
export const FAKE_PENDING_MS = 5000;

type Choice = 'buy' | 'pending' | 'cancel';

/** The fake purchase sheet, open while a purchase waits for a choice. */
export const fakeStoreSheet = createStore<{ choose: ((choice: Choice) => void) | null }>(() => ({
  choose: null,
}));

export function useFakeStoreSheetOpen(): boolean {
  return useStore(fakeStoreSheet, (s) => s.choose !== null);
}

let owned = false;
let counter = 0;
const listeners = new Set<(update: PurchaseUpdate) => void>();
const timers = new Set<ReturnType<typeof setTimeout>>();

function emit(update: PurchaseUpdate) {
  for (const listener of [...listeners]) listener(update);
}

function newPurchase(): StorePurchase {
  counter += 1;
  return { productId: REMOVE_ADS_ID, transactionId: `fake-${counter}`, raw: null };
}

export function createFakePurchasesAdapter(): PurchasesAdapter {
  return {
    kind: 'fake',
    connect: () => Promise.resolve(),
    fetchProduct: (id) =>
      Promise.resolve(id === REMOVE_ADS_ID ? { id, displayPrice: FAKE_PRICE } : null),
    requestPurchase: () =>
      new Promise<void>((resolve) => {
        if (fakeStoreSheet.getState().choose) {
          resolve();
          return;
        }
        fakeStoreSheet.setState({
          choose: (choice) => {
            fakeStoreSheet.setState({ choose: null });
            resolve();
            if (choice === 'cancel') {
              emit({ kind: 'cancelled' });
            } else if (choice === 'buy') {
              owned = true;
              emit({ kind: 'purchased', purchase: newPurchase() });
            } else {
              emit({ kind: 'pending', productId: REMOVE_ADS_ID });
              const timer = setTimeout(() => {
                timers.delete(timer);
                owned = true;
                emit({ kind: 'purchased', purchase: newPurchase() });
              }, FAKE_PENDING_MS);
              timers.add(timer);
            }
          },
        });
      }),
    ownedPurchases: () =>
      Promise.resolve({
        purchases: owned
          ? [{ productId: REMOVE_ADS_ID, transactionId: 'fake-owned', raw: null }]
          : [],
        fromStore: true,
      }),
    finish: () => Promise.resolve(),
    onUpdate(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/** `fake-store-buy`, `fake-store-pending`, `fake-store-cancel`. */
export function chooseFakeStore(choice: Choice): void {
  fakeStoreSheet.getState().choose?.(choice);
}

/** Test only: the in memory "owned" flag (a refund sets it false). */
export function setFakeOwnedForTests(value: boolean): void {
  owned = value;
}

/** Test only: close the sheet, forget the flag, the listeners and the pending approval. */
export function resetFakePurchasesForTests(): void {
  for (const timer of timers) clearTimeout(timer);
  timers.clear();
  listeners.clear();
  owned = false;
  counter = 0;
  fakeStoreSheet.setState({ choose: null });
}
