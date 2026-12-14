// The purchases service (spec 0018 AC-7 to AC-11): the Remove ads product, buying, restoring,
// the silent launch check and the purchase listener. The only file that imports `expo-iap`
// (AC-1, enforced by ESLint). It picks an adapter once, at `initPurchases()`: the native store in
// dev, preview and production builds, the fake in Expo Go, the e2e build and Jest. Every store
// call is wrapped: a fault reports once per session and means "no answer" (AC-14).

import { Platform } from 'react-native';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

import { purchaseStore } from '@/stores/purchaseStore';

import { chooseAdapter } from './adapterChoice';
import { onAdsRemoved } from './ads';
import type { RemoveAdsSource } from './analyticsEvents';
import { track } from './analytics';
import { createFakePurchasesAdapter } from './purchasesFake';
import {
  REMOVE_ADS_ID,
  type OwnedAnswer,
  type PurchaseUpdate,
  type PurchasesAdapter,
  type StoreProduct,
  type StorePurchase,
} from './purchasesPort';
import { announce } from './screenReader';
import { reportError } from './sentry';

export { REMOVE_ADS_ID } from './purchasesPort';

// AC-8, AC-9: every status line, shared with the tests.
export const MSG_REMOVED = 'Ads removed';
export const MSG_RESTORED = 'Ads restored';
export const MSG_NOTHING_TO_RESTORE = 'No purchase to restore on this account.';
export const MSG_STORE_UNREACHABLE = "Couldn't reach the store. Try again later.";
export const MSG_PURCHASE_FAILED = "The purchase didn't go through. You weren't charged.";

/** AC-7: a status line clears after this long. */
export const MESSAGE_MS = 5000;
/** AC-9, AC-10: the store gets this long to answer a restore or the launch check. */
export const STORE_TIMEOUT_MS = 10_000;
/** AC-10: a "not owned" answer counts only from this long after launch. */
export const REFUND_GUARD_MS = 60_000;

export type PurchaseStatus = 'idle' | 'buying' | 'pending' | 'restoring';

interface Runtime {
  product: StoreProduct | null;
  status: PurchaseStatus;
  message: string | null;
}

const initialRuntime: Runtime = { product: null, status: 'idle', message: null };
const runtime = createStore<Runtime>(() => ({ ...initialRuntime }));

let adapter: PurchasesAdapter | null = null;
let initialized = false;
let reported = false;
let connected = false;
let launchAt = 0;
let settingsOpen = false;
let messageTimer: ReturnType<typeof setTimeout> | null = null;
let refundTimer: ReturnType<typeof setTimeout> | null = null;
/** Where the purchase in flight (or pending approval) started, for `remove_ads_purchased`. */
let buySource: RemoveAdsSource | null = null;
/** Transactions already applied this session: a second copy only finishes again (AC-8). */
const applied = new Set<string>();
let unsubscribe: (() => void) | null = null;

// ---------------------------------------------------------------------------
// Faults (AC-14)

function reportOnce(action: string, error: unknown): void {
  if (reported) return;
  reported = true;
  try {
    reportError(error, { area: 'purchases', action });
  } catch {
    // Reporting must never throw into the app.
  }
}

class StoreTimeout extends Error {}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new StoreTimeout('store timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

// ---------------------------------------------------------------------------
// Status line (AC-7)

function clearMessageTimer(): void {
  if (messageTimer) clearTimeout(messageTimer);
  messageTimer = null;
}

/**
 * Shows a status line under the Purchases group. Dropped when Settings is not open (the row's
 * own state tells the story next time). The same line already showing is kept, not repeated.
 */
function showMessage(text: string): void {
  if (!settingsOpen) return;
  clearMessageTimer();
  messageTimer = setTimeout(() => {
    messageTimer = null;
    runtime.setState({ message: null });
  }, MESSAGE_MS);
  if (runtime.getState().message === text) return;
  runtime.setState({ message: text });
  // iOS reads a live region change less reliably than Android, so it gets an announcement too.
  if (Platform.OS === 'ios') announce(text);
}

export function clearMessage(): void {
  clearMessageTimer();
  runtime.setState({ message: null });
}

/** Settings calls this on mount; the returned function on unmount (which clears the line). */
export function openPurchasesScreen(): () => void {
  settingsOpen = true;
  return () => {
    settingsOpen = false;
    clearMessage();
  };
}

// ---------------------------------------------------------------------------
// Ownership (AC-8 to AC-10)

function setStatus(status: PurchaseStatus): void {
  runtime.setState({ status });
}

function finish(purchase: StorePurchase): void {
  const target = adapter;
  if (!target) return;
  target.finish(purchase).catch((error: unknown) => reportOnce('finish', error));
}

/**
 * The success rule (AC-8, AC-10): the entitlement on, then finish the transaction. The message,
 * the event and `onAdsRemoved()` happen only on the false to true change, and only once per
 * transaction.
 */
function applyOwned(purchase: StorePurchase, on: (changed: boolean) => void): void {
  const first = !applied.has(purchase.transactionId);
  applied.add(purchase.transactionId);
  let changed = false;
  try {
    changed = purchaseStore.getState().markOwned(Date.now());
  } catch (error) {
    reportOnce('save', error);
  }
  finish(purchase);
  if (!first) return;
  if (changed) {
    try {
      onAdsRemoved();
    } catch (error) {
      reportOnce('ads', error);
    }
  }
  on(changed);
}

function handleUpdate(update: PurchaseUpdate): void {
  const status = runtime.getState().status;
  switch (update.kind) {
    case 'purchased': {
      if (update.purchase.productId !== REMOVE_ADS_ID) return;
      const source = buySource ?? 'settings';
      if (status === 'buying' || status === 'pending') setStatus('idle');
      buySource = null;
      applyOwned(update.purchase, (changed) => {
        if (!changed) return;
        showMessage(MSG_REMOVED);
        track({ name: 'remove_ads_purchased', props: { source } });
      });
      return;
    }
    case 'pending':
      if (update.productId === REMOVE_ADS_ID) setStatus('pending');
      return;
    case 'cancelled':
      if (status === 'buying') {
        setStatus('idle');
        buySource = null;
      }
      return;
    case 'error':
      if (status === 'buying') {
        setStatus('idle');
        buySource = null;
        showMessage(MSG_PURCHASE_FAILED);
      }
      reportOnce('buy', update.error);
      return;
  }
}

function ownsRemoveAds(answer: OwnedAnswer): StorePurchase | undefined {
  return answer.purchases.find((p) => p.productId === REMOVE_ADS_ID);
}

/**
 * AC-10: the silent check. "Owned" turns it on at once. "Not owned" counts toward turning it off
 * only when the connection was ready, the answer came from the store, the check started at least
 * 60 s after launch, and the previous launch's check said the same.
 */
async function silentCheck(counts: boolean): Promise<void> {
  const target = adapter;
  if (!target) return;
  let answer: OwnedAnswer;
  try {
    answer = await withTimeout(target.ownedPurchases(), STORE_TIMEOUT_MS);
  } catch (error) {
    // Offline or slow: the saved value stays, the streak is unchanged.
    if (!(error instanceof StoreTimeout)) reportOnce('check', error);
    return;
  }
  const found = ownsRemoveAds(answer);
  if (found) {
    applyOwned(found, (changed) => {
      if (changed) track({ name: 'remove_ads_restored', props: { source: 'launch_check' } });
    });
    return;
  }
  const record = purchaseStore.getState();
  if (!record.adsRemoved) return;
  if (!counts || !connected || !answer.fromStore) {
    // Too early to trust: check again once the guard time has passed.
    scheduleRefundCheck();
    return;
  }
  const streak = record.notOwnedStreak + 1;
  try {
    if (streak >= 2) record.markNotOwned(Date.now());
    record.setNotOwnedStreak(streak);
  } catch (error) {
    reportOnce('save', error);
  }
}

function scheduleRefundCheck(): void {
  if (refundTimer) return;
  const wait = Math.max(0, launchAt + REFUND_GUARD_MS - Date.now());
  refundTimer = setTimeout(() => {
    void silentCheck(true);
  }, wait);
}

// ---------------------------------------------------------------------------
// The native adapter (`expo-iap`), loaded lazily so Expo Go never touches the native module.

type IapSdk = typeof import('expo-iap');
type IapPurchase = import('expo-iap').Purchase;

/* eslint-disable @typescript-eslint/no-require-imports -- AC-1: the SDK loads lazily inside the native adapter, so Expo Go and Jest never load the native module. */
function loadIapSdk(): IapSdk {
  return require('expo-iap') as IapSdk;
}
/* eslint-enable @typescript-eslint/no-require-imports */

function toStorePurchase(purchase: IapPurchase): StorePurchase {
  const transactionId = (purchase as { transactionId?: string | null }).transactionId;
  return {
    productId: purchase.productId,
    transactionId: transactionId ?? purchase.id,
    raw: purchase,
  };
}

/** Exported for the adapter contract suite, which runs it on a mocked `expo-iap`. */
export function createNativePurchasesAdapter(): PurchasesAdapter {
  const iap = loadIapSdk();
  const listeners = new Set<(update: PurchaseUpdate) => void>();
  let subscriptions: { remove(): void }[] = [];
  // expo-iap may report one failure twice (the error event and the rejected request), so the
  // same failure code is passed on once per request.
  let failedWith: string | null = null;

  const emit = (update: PurchaseUpdate) => {
    for (const listener of [...listeners]) listener(update);
  };

  const owned = async (): Promise<OwnedAnswer> => {
    const list = await iap.getAvailablePurchases();
    return {
      // StoreKit 2 verified transactions and Play purchases in the PURCHASED state (AC-8).
      purchases: (list ?? []).filter((p) => p.purchaseState === 'purchased').map(toStorePurchase),
      fromStore: true,
    };
  };

  const onError = (error: unknown) => {
    const code = (error as { code?: string } | null)?.code;
    const key = code ?? 'unknown';
    if (failedWith === key) return;
    failedWith = key;
    if (iap.isUserCancelledError(error) || code === iap.ErrorCode.UserCancelled) {
      emit({ kind: 'cancelled' });
    } else if (code === iap.ErrorCode.Pending || code === iap.ErrorCode.DeferredPayment) {
      emit({ kind: 'pending', productId: REMOVE_ADS_ID });
    } else if (code === iap.ErrorCode.AlreadyOwned) {
      // Already bought on this account: apply what the store holds instead of an error.
      void owned()
        .then((answer) => {
          for (const purchase of answer.purchases) emit({ kind: 'purchased', purchase });
        })
        .catch((cause: unknown) => emit({ kind: 'error', error: cause }));
    } else {
      emit({ kind: 'error', error });
    }
  };

  const subscribe = () => {
    if (subscriptions.length > 0) return;
    subscriptions = [
      iap.purchaseUpdatedListener((purchase) => {
        if (purchase.purchaseState === 'purchased') {
          emit({ kind: 'purchased', purchase: toStorePurchase(purchase) });
        } else if (purchase.purchaseState === 'pending') {
          emit({ kind: 'pending', productId: purchase.productId });
        }
      }),
      iap.purchaseErrorListener(onError),
    ];
  };

  return {
    kind: 'native',
    connect: async () => {
      const ready = await iap.initConnection();
      if (ready === false) throw new Error('store connection refused');
    },
    fetchProduct: async (id) => {
      const list = (await iap.fetchProducts({ skus: [id], type: 'in-app' })) as
        { id: string; displayPrice: string }[] | null;
      const product = (list ?? []).find((p) => p.id === id);
      return product ? { id: product.id, displayPrice: product.displayPrice } : null;
    },
    requestPurchase: async (id) => {
      failedWith = null;
      try {
        await iap.requestPurchase({
          type: 'in-app',
          request: { apple: { sku: id }, google: { skus: [id] } },
        });
      } catch (error) {
        onError(error);
      }
    },
    ownedPurchases: owned,
    finish: async (purchase) => {
      await iap.finishTransaction({ purchase: purchase.raw as IapPurchase, isConsumable: false });
    },
    onUpdate(listener) {
      listeners.add(listener);
      subscribe();
      return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        for (const subscription of subscriptions) subscription.remove();
        subscriptions = [];
      };
    },
  };
}

function pickAdapter(): PurchasesAdapter | null {
  try {
    return chooseAdapter() === 'fake'
      ? createFakePurchasesAdapter()
      : createNativePurchasesAdapter();
  } catch (error) {
    reportOnce('adapter', error);
    return null;
  }
}

/**
 * Called once from the root layout after the first screen renders: registers the purchase
 * listener, connects, loads the product, then quietly reads the current purchases (AC-10).
 */
export function initPurchases(): void {
  if (initialized) return;
  initialized = true;
  launchAt = Date.now();
  adapter = pickAdapter();
  const target = adapter;
  if (!target) return;
  try {
    unsubscribe = target.onUpdate(handleUpdate);
  } catch (error) {
    reportOnce('listener', error);
  }
  void (async () => {
    try {
      await withTimeout(target.connect(), STORE_TIMEOUT_MS);
      connected = true;
    } catch (error) {
      if (!(error instanceof StoreTimeout)) reportOnce('connect', error);
      return;
    }
    try {
      const product = await target.fetchProduct(REMOVE_ADS_ID);
      runtime.setState({ product });
    } catch (error) {
      reportOnce('product', error);
    }
    await silentCheck(Date.now() - launchAt >= REFUND_GUARD_MS);
  })();
}

/**
 * AC-8: Settings' Remove ads row or the results link. Only when the product has loaded, ads are
 * not removed yet, and nothing else is running; any other tap does nothing.
 */
export async function buyRemoveAds(source: RemoveAdsSource): Promise<void> {
  const target = adapter;
  const { product, status } = runtime.getState();
  if (!target || !product || status !== 'idle' || purchaseStore.getState().adsRemoved) return;
  buySource = source;
  setStatus('buying');
  track({ name: 'remove_ads_viewed', props: { source } });
  try {
    await target.requestPurchase(REMOVE_ADS_ID);
  } catch (error) {
    handleUpdate({ kind: 'error', error });
  }
}

/** AC-9: Restore purchase. Never turns `adsRemoved` off. */
export async function restorePurchases(): Promise<void> {
  const target = adapter;
  const before = runtime.getState().status;
  if (!target || (before !== 'idle' && before !== 'pending')) return;
  setStatus('restoring');
  try {
    const answer = await withTimeout(target.ownedPurchases(), STORE_TIMEOUT_MS);
    const found = ownsRemoveAds(answer);
    if (found) {
      applyOwned(found, (changed) => {
        if (changed) track({ name: 'remove_ads_restored', props: { source: 'restore' } });
      });
      showMessage(MSG_RESTORED);
    } else {
      showMessage(MSG_NOTHING_TO_RESTORE);
    }
  } catch (error) {
    if (!(error instanceof StoreTimeout)) reportOnce('restore', error);
    showMessage(MSG_STORE_UNREACHABLE);
  } finally {
    if (runtime.getState().status === 'restoring') {
      setStatus(before === 'pending' && !purchaseStore.getState().adsRemoved ? 'pending' : 'idle');
    }
  }
}

export interface PurchasesView {
  adsRemoved: boolean;
  product: StoreProduct | null;
  status: PurchaseStatus;
  message: string | null;
  clearMessage: () => void;
}

export function usePurchases(): PurchasesView {
  const adsRemoved = useStore(purchaseStore, (s) => s.adsRemoved);
  const product = useStore(runtime, (s) => s.product);
  const status = useStore(runtime, (s) => s.status);
  const message = useStore(runtime, (s) => s.message);
  return { adsRemoved, product, status, message, clearMessage };
}

/** AC-11: the product has loaded (the results link needs it). */
export function productLoaded(): boolean {
  return runtime.getState().product !== null;
}

/** Test only: forget the adapter, the timers and every session flag. */
export function resetPurchasesForTests(): void {
  unsubscribe?.();
  unsubscribe = null;
  clearMessageTimer();
  if (refundTimer) clearTimeout(refundTimer);
  refundTimer = null;
  runtime.setState({ ...initialRuntime });
  adapter = null;
  initialized = reported = connected = settingsOpen = false;
  launchAt = 0;
  buySource = null;
  applied.clear();
}
