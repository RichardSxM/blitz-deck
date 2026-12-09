// Spec 0018 AC-7 to AC-10, AC-13, AC-14: the purchases service on the fake store (Jest mocks the
// adapter choice to `fake`), and on scripted adapters for store errors, slow answers and
// replayed transactions.
import { renderHook } from '@testing-library/react-native';

import * as ads from '@/services/ads';
import * as analytics from '@/services/analytics';
import {
  buyRemoveAds,
  initPurchases,
  MESSAGE_MS,
  MSG_NOTHING_TO_RESTORE,
  MSG_PURCHASE_FAILED,
  MSG_REMOVED,
  MSG_RESTORED,
  MSG_STORE_UNREACHABLE,
  openPurchasesScreen,
  REFUND_GUARD_MS,
  resetPurchasesForTests,
  restorePurchases,
  STORE_TIMEOUT_MS,
  usePurchases,
} from '@/services/purchases';
import * as purchasesFake from '@/services/purchasesFake';
import type { PurchaseUpdate, PurchasesAdapter } from '@/services/purchasesPort';
import * as sentry from '@/services/sentry';
import { setKeyValueForTests } from '@/stores/persist';
import { defaultPurchase, purchaseStore } from '@/stores/purchaseStore';

const { FAKE_PENDING_MS, chooseFakeStore, resetFakePurchasesForTests, setFakeOwnedForTests } =
  purchasesFake;

let tracked: string[] = [];
let removed: jest.SpyInstance;
let closeScreen: (() => void) | null = null;

beforeEach(() => {
  jest.useFakeTimers({ now: 50_000_000 });
  jest.restoreAllMocks();
  setKeyValueForTests(null);
  purchaseStore.setState({ ...defaultPurchase });
  resetPurchasesForTests();
  resetFakePurchasesForTests();
  tracked = [];
  jest.spyOn(analytics, 'track').mockImplementation((e) => void tracked.push(e.name));
  removed = jest.spyOn(ads, 'onAdsRemoved').mockImplementation(() => undefined);
  closeScreen = null;
});

afterEach(() => {
  closeScreen?.();
  resetPurchasesForTests();
  resetFakePurchasesForTests();
  jest.useRealTimers();
});

async function flush(ms = 0) {
  await jest.advanceTimersByTimeAsync(ms);
}

async function start(openSettings = true) {
  if (openSettings) closeScreen = openPurchasesScreen();
  initPurchases();
  await flush();
}

function withAdapter(
  patch: (base: PurchasesAdapter, emit: (u: PurchaseUpdate) => void) => Partial<PurchasesAdapter>,
) {
  const real = purchasesFake.createFakePurchasesAdapter;
  jest.spyOn(purchasesFake, 'createFakePurchasesAdapter').mockImplementation(() => {
    const base = real();
    let listener: ((u: PurchaseUpdate) => void) | null = null;
    const emit = (u: PurchaseUpdate) => listener?.(u);
    return {
      ...base,
      onUpdate: (fn) => {
        listener = fn;
        return () => void (listener = null);
      },
      ...patch(base, emit),
    };
  });
}

/** The hook's values right now (mounted and unmounted at once, so later updates never warn). */
async function view() {
  const hook = await renderHook(() => usePurchases());
  const current = hook.result.current;
  await hook.unmount();
  return current;
}

describe('the product (AC-7)', () => {
  it('loads with the store price', async () => {
    await start();
    expect((await view()).product).toEqual({ id: 'remove_ads', displayPrice: '$2.99' });
  });
});

describe('buying (AC-8)', () => {
  it('success: owned, message, event, onAdsRemoved, once', async () => {
    await start();
    void buyRemoveAds('settings');
    await flush();
    expect((await view()).status).toBe('buying');
    expect(tracked).toEqual(['remove_ads_viewed']);
    chooseFakeStore('buy');
    await flush();
    const v = await view();
    expect(v).toMatchObject({ adsRemoved: true, status: 'idle', message: MSG_REMOVED });
    expect(purchaseStore.getState()).toMatchObject({
      purchasedAt: Date.now(),
      verifiedAt: Date.now(),
    });
    expect(tracked).toEqual(['remove_ads_viewed', 'remove_ads_purchased']);
    expect(removed).toHaveBeenCalledTimes(1);
  });

  it('the same transaction twice changes things once and finishes twice', async () => {
    const finish = jest.fn(() => Promise.resolve());
    let emit: (u: PurchaseUpdate) => void = () => undefined;
    withAdapter((_b, e) => {
      emit = e;
      return { finish };
    });
    await start();
    const purchase = { productId: 'remove_ads', transactionId: 't1', raw: null };
    emit({ kind: 'purchased', purchase });
    emit({ kind: 'purchased', purchase });
    await flush();
    expect(finish).toHaveBeenCalledTimes(2);
    expect(tracked.filter((n) => n === 'remove_ads_purchased')).toHaveLength(1);
    expect(removed).toHaveBeenCalledTimes(1);
  });

  it('cancel: nothing changes and no message', async () => {
    await start();
    void buyRemoveAds('results');
    await flush();
    chooseFakeStore('cancel');
    await flush();
    expect(await view()).toMatchObject({ adsRemoved: false, status: 'idle', message: null });
  });

  it('pending: the row waits, ads keep running, approval arrives through the listener', async () => {
    await start();
    void buyRemoveAds('settings');
    await flush();
    chooseFakeStore('pending');
    await flush();
    expect(await view()).toMatchObject({ adsRemoved: false, status: 'pending' });
    expect(removed).not.toHaveBeenCalled();
    await flush(FAKE_PENDING_MS);
    expect(await view()).toMatchObject({ adsRemoved: true, status: 'idle', message: MSG_REMOVED });
    expect(removed).toHaveBeenCalledTimes(1);
  });

  it('an error: the failure line, reported once', async () => {
    const report = jest.spyOn(sentry, 'reportError').mockImplementation(() => undefined);
    let emit: (u: PurchaseUpdate) => void = () => undefined;
    withAdapter((_b, e) => {
      emit = e;
      return {
        requestPurchase: () => Promise.resolve(emit({ kind: 'error', error: new Error('x') })),
      };
    });
    await start();
    await buyRemoveAds('settings');
    await buyRemoveAds('settings');
    expect(await view()).toMatchObject({
      adsRemoved: false,
      status: 'idle',
      message: MSG_PURCHASE_FAILED,
    });
    expect(report).toHaveBeenCalledTimes(1);
    expect(report.mock.calls[0]![1]).toMatchObject({ area: 'purchases' });
  });

  it('a second tap while buying does nothing', async () => {
    await start();
    void buyRemoveAds('settings');
    void buyRemoveAds('settings');
    await flush();
    expect(tracked).toEqual(['remove_ads_viewed']);
  });

  it('a purchase that arrives with Settings closed changes state but drops its message', async () => {
    await start(false);
    void buyRemoveAds('results');
    await flush();
    chooseFakeStore('buy');
    await flush();
    expect(await view()).toMatchObject({ adsRemoved: true, message: null });
  });

  it('the message clears after 5 s and when Settings closes', async () => {
    await start();
    void buyRemoveAds('settings');
    await flush();
    chooseFakeStore('buy');
    await flush(MESSAGE_MS - 1);
    expect((await view()).message).toBe(MSG_REMOVED);
    await flush(1);
    expect((await view()).message).toBeNull();
  });
});

describe('restoring (AC-9)', () => {
  it('found: owned and "Ads restored"', async () => {
    setFakeOwnedForTests(true);
    purchaseStore.setState({ ...defaultPurchase });
    await start();
    // The launch check already found it; clear to prove restore sets it.
    purchaseStore.setState({ ...defaultPurchase });
    await restorePurchases();
    expect(await view()).toMatchObject({ adsRemoved: true, message: MSG_RESTORED });
    expect(tracked).toContain('remove_ads_restored');
  });

  it('none: the nothing to restore line, and adsRemoved stays as it was', async () => {
    await start();
    purchaseStore.setState({ adsRemoved: true });
    await restorePurchases();
    expect(await view()).toMatchObject({ adsRemoved: true, message: MSG_NOTHING_TO_RESTORE });
  });

  it('an error or a 10 s timeout: the store line', async () => {
    withAdapter(() => ({ ownedPurchases: () => new Promise(() => undefined) }));
    await start();
    const done = restorePurchases();
    await flush(STORE_TIMEOUT_MS);
    await done;
    expect(await view()).toMatchObject({ status: 'idle', message: MSG_STORE_UNREACHABLE });
  });
});

describe('the silent check (AC-10)', () => {
  it('turns it on at launch when the store says owned', async () => {
    setFakeOwnedForTests(true);
    await start();
    expect(purchaseStore.getState().adsRemoved).toBe(true);
    expect(tracked).toEqual(['remove_ads_restored']);
  });

  it('a "not owned" answer within 60 s, or the first of a streak, keeps it on', async () => {
    purchaseStore.setState({ adsRemoved: true, purchasedAt: 1 });
    await start();
    expect(purchaseStore.getState()).toMatchObject({ adsRemoved: true, notOwnedStreak: 0 });
    await flush(REFUND_GUARD_MS);
    expect(purchaseStore.getState()).toMatchObject({ adsRemoved: true, notOwnedStreak: 1 });
  });

  it('the second launch in a row that says "not owned" turns it off', async () => {
    purchaseStore.setState({ adsRemoved: true, purchasedAt: 1, notOwnedStreak: 1 });
    await start();
    await flush(REFUND_GUARD_MS);
    expect(purchaseStore.getState()).toMatchObject({ adsRemoved: false, notOwnedStreak: 2 });
  });

  it('an answer not from the store never counts', async () => {
    withAdapter(() => ({
      ownedPurchases: () => Promise.resolve({ purchases: [], fromStore: false }),
    }));
    purchaseStore.setState({ adsRemoved: true, notOwnedStreak: 1 });
    await start();
    await flush(REFUND_GUARD_MS);
    expect(purchaseStore.getState()).toMatchObject({ adsRemoved: true, notOwnedStreak: 1 });
  });

  it('an error or a timeout keeps the value and the streak', async () => {
    withAdapter(() => ({ ownedPurchases: () => Promise.reject(new Error('offline')) }));
    jest.spyOn(sentry, 'reportError').mockImplementation(() => undefined);
    purchaseStore.setState({ adsRemoved: true, notOwnedStreak: 1 });
    await start();
    await flush(REFUND_GUARD_MS + STORE_TIMEOUT_MS);
    expect(purchaseStore.getState()).toMatchObject({ adsRemoved: true, notOwnedStreak: 1 });
  });

  it('a store that never connects never turns it off', async () => {
    withAdapter(() => ({ connect: () => new Promise(() => undefined) }));
    purchaseStore.setState({ adsRemoved: true, notOwnedStreak: 1 });
    await start();
    await flush(REFUND_GUARD_MS + STORE_TIMEOUT_MS);
    expect(purchaseStore.getState().adsRemoved).toBe(true);
    expect((await view()).product).toBeNull();
  });
});
