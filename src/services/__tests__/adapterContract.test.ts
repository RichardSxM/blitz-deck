// Spec 0018 AC-17: one contract suite for every ads and store adapter, so the fakes can't drift
// from the native interface. Each adapter brings a driver that plays the user's part (closing an
// ad, earning a reward, choosing in the store sheet); the assertions are shared. The native
// adapters run on mocked SDKs that copy the real ones' edges: `load()` ignores repeats until a
// close or error, `show()` rejects when nothing is loaded, and a store failure arrives twice
// (the error event and the rejected request).
import { createNativeAdsAdapter } from '@/services/ads';
import type { AdCallbacks, AdFormat, AdsAdapter } from '@/services/adsPort';
import {
  closeFakeAd,
  createFakeAdsAdapter,
  earnFakeReward,
  FAKE_LOAD_MS,
  resetFakeAdsForTests,
} from '@/services/adsFake';
import {
  chooseFakeStore,
  createFakePurchasesAdapter,
  resetFakePurchasesForTests,
} from '@/services/purchasesFake';
import { createNativePurchasesAdapter } from '@/services/purchases';
import {
  REMOVE_ADS_ID,
  type PurchasesAdapter,
  type PurchaseUpdate,
} from '@/services/purchasesPort';

jest.mock('expo-constants', () => {
  const units = {
    interstitial: 'ca-app-pub-3940256099942544/4411468910',
    rewarded: 'ca-app-pub-3940256099942544/1712485313',
  };
  return {
    __esModule: true,
    default: { expoConfig: { extra: { adUnits: { ios: units, android: units } } } },
  };
});

// --- A mocked react-native-google-mobile-ads ---------------------------------------------------

type MockListener = (payload?: unknown) => void;

interface MockAd {
  rewarded: boolean;
  loaded: boolean;
  loadCalled: boolean;
  emit(type: string, payload?: unknown): void;
}

const mockAds = { instances: [] as MockAd[], showing: null as MockAd | null };

jest.mock('react-native-google-mobile-ads', () => {
  class Ad {
    listeners = new Map<string, Set<MockListener>>();
    loaded = false;
    loadCalled = false;
    showRequested = false;
    rewarded: boolean;
    constructor(isRewarded: boolean) {
      this.rewarded = isRewarded;
      mockAds.instances.push(this);
    }
    emit(type: string, payload?: unknown) {
      if (type === 'loaded' || type === 'rewarded_loaded') this.loaded = true;
      if (type === 'closed' || type === 'error') {
        this.loaded = false;
        this.loadCalled = false;
        this.showRequested = false;
      }
      for (const listener of [...(this.listeners.get(type) ?? [])]) listener(payload);
    }
    addAdEventListener(type: string, listener: MockListener) {
      const set = this.listeners.get(type) ?? new Set<MockListener>();
      set.add(listener);
      this.listeners.set(type, set);
      return () => set.delete(listener);
    }
    load() {
      if (this.loaded || this.loadCalled) return;
      this.loadCalled = true;
    }
    show() {
      if (!this.loaded) return Promise.reject(new Error('has not loaded'));
      if (this.showRequested) return Promise.reject(new Error('show already requested'));
      this.showRequested = true;
      mockAds.showing = this;
      this.emit('opened');
      return Promise.resolve();
    }
  }
  const consent = { canRequestAds: true, privacyOptionsRequirementStatus: 'NOT_REQUIRED' };
  return {
    __esModule: true,
    default: () => ({
      setRequestConfiguration: () => Promise.resolve(),
      initialize: () => Promise.resolve([]),
    }),
    MaxAdContentRating: { PG: 'PG' },
    AdsConsentDebugGeography: { EEA: 1 },
    AdsConsentPrivacyOptionsRequirementStatus: { REQUIRED: 'REQUIRED' },
    AdsConsent: {
      requestInfoUpdate: () => Promise.resolve(consent),
      loadAndShowConsentFormIfRequired: () => Promise.resolve(consent),
      showPrivacyOptionsForm: () => Promise.resolve(consent),
      getConsentInfo: () => Promise.resolve(consent),
    },
    AdEventType: { LOADED: 'loaded', ERROR: 'error', OPENED: 'opened', CLOSED: 'closed' },
    RewardedAdEventType: { LOADED: 'rewarded_loaded', EARNED_REWARD: 'rewarded_earned_reward' },
    InterstitialAd: { createForAdRequest: () => new Ad(false) },
    RewardedAd: { createForAdRequest: () => new Ad(true) },
  };
});

function mockShowing(): MockAd {
  if (!mockAds.showing) throw new Error('no ad is showing');
  return mockAds.showing;
}

// --- A mocked expo-iap --------------------------------------------------------------------------

interface MockPurchase {
  id: string;
  productId: string;
  transactionId: string;
  purchaseState: 'purchased' | 'pending';
}

const mockIap = {
  updated: new Set<(p: MockPurchase) => void>(),
  failed: new Set<(e: unknown) => void>(),
  owned: [] as MockPurchase[],
  request: null as null | { sku: string; resolve(): void; reject(e: unknown): void },
  count: 0,
};

jest.mock('expo-iap', () => {
  const subscribe = <T>(set: Set<T>, listener: T) => {
    set.add(listener);
    return { remove: () => set.delete(listener) };
  };
  return {
    ErrorCode: {
      UserCancelled: 'user-cancelled',
      Pending: 'pending',
      DeferredPayment: 'deferred-payment',
      AlreadyOwned: 'already-owned',
    },
    isUserCancelledError: (e: unknown) => (e as { code?: string })?.code === 'user-cancelled',
    initConnection: () => Promise.resolve(true),
    fetchProducts: ({ skus }: { skus: string[] }) =>
      Promise.resolve(skus.map((id) => ({ id, displayPrice: '$2.99' }))),
    requestPurchase: ({ request }: { request: { apple: { sku: string } } }) =>
      new Promise<void>((resolve, reject) => {
        mockIap.request = { sku: request.apple.sku, resolve, reject };
      }),
    getAvailablePurchases: () => Promise.resolve([...mockIap.owned]),
    finishTransaction: () => Promise.resolve(),
    purchaseUpdatedListener: (l: (p: MockPurchase) => void) => subscribe(mockIap.updated, l),
    purchaseErrorListener: (l: (e: unknown) => void) => subscribe(mockIap.failed, l),
  };
});

function mockRequest() {
  if (!mockIap.request) throw new Error('no purchase was requested');
  const request = mockIap.request;
  mockIap.request = null;
  return request;
}

interface AdsDriver {
  name: string;
  make(): AdsAdapter;
  /** Lets a requested load finish. */
  finishLoad(): Promise<void>;
  close(): void;
  earn(): void;
  reset(): void;
}

interface StoreDriver {
  name: string;
  make(): PurchasesAdapter;
  buy(): void;
  cancel(): void;
  reset(): void;
}

const fakeAds: AdsDriver = {
  name: 'fake ads',
  make: createFakeAdsAdapter,
  finishLoad: () => jest.advanceTimersByTimeAsync(FAKE_LOAD_MS),
  close: closeFakeAd,
  earn: earnFakeReward,
  reset: resetFakeAdsForTests,
};

const fakeStore: StoreDriver = {
  name: 'fake store',
  make: createFakePurchasesAdapter,
  buy: () => chooseFakeStore('buy'),
  cancel: () => chooseFakeStore('cancel'),
  reset: resetFakePurchasesForTests,
};

const nativeAds: AdsDriver = {
  name: 'native ads (mocked SDK)',
  make: () => {
    const adapter = createNativeAdsAdapter();
    if (!adapter) throw new Error('no ad units');
    return adapter;
  },
  finishLoad: async () => {
    for (const ad of mockAds.instances) {
      if (ad.loadCalled && !ad.loaded) ad.emit(ad.rewarded ? 'rewarded_loaded' : 'loaded');
    }
    await jest.advanceTimersByTimeAsync(0);
  },
  close: () => {
    mockShowing().emit('closed');
    mockAds.showing = null;
  },
  earn: () => {
    mockShowing().emit('rewarded_earned_reward');
    mockShowing().emit('closed');
    mockAds.showing = null;
  },
  reset: () => {
    mockAds.instances = [];
    mockAds.showing = null;
  },
};

const nativeStore: StoreDriver = {
  name: 'native store (mocked expo-iap)',
  make: createNativePurchasesAdapter,
  buy: () => {
    const request = mockRequest();
    mockIap.count += 1;
    const purchase: MockPurchase = {
      id: `order-${mockIap.count}`,
      productId: request.sku,
      transactionId: `tx-${mockIap.count}`,
      purchaseState: 'purchased',
    };
    mockIap.owned.push(purchase);
    for (const listener of [...mockIap.updated]) listener(purchase);
    request.resolve();
  },
  cancel: () => {
    const request = mockRequest();
    const error = { code: 'user-cancelled', message: 'cancelled' };
    for (const listener of [...mockIap.failed]) listener(error);
    request.reject(error);
  },
  reset: () => {
    mockIap.updated.clear();
    mockIap.failed.clear();
    mockIap.owned = [];
    mockIap.request = null;
  },
};

function recorder(): AdCallbacks & { events: string[] } {
  const events: string[] = [];
  return {
    events,
    onLoaded: () => events.push('loaded'),
    onLoadFailed: () => events.push('loadFailed'),
    onOpened: () => events.push('opened'),
    onClosed: () => events.push('closed'),
    onShowFailed: () => events.push('showFailed'),
    onEarned: () => events.push('earned'),
  };
}

function adsContract(driver: AdsDriver): void {
  describe(`${driver.name} meets the ads contract`, () => {
    beforeEach(() => {
      jest.useFakeTimers();
      driver.reset();
    });
    afterEach(() => {
      driver.reset();
      jest.useRealTimers();
    });

    it('answers consent with both flags', async () => {
      const adapter = driver.make();
      for (const consent of [
        await adapter.requestConsentInfo(),
        await adapter.showConsentFormIfRequired(),
        await adapter.showPrivacyOptionsForm(),
      ]) {
        expect(typeof consent.canRequestAds).toBe('boolean');
        expect(typeof consent.privacyOptionsRequired).toBe('boolean');
      }
      await expect(adapter.initialize()).resolves.toBeUndefined();
    });

    it.each<AdFormat>(['interstitial', 'rewarded'])(
      'a %s loads, opens, closes, and can load again',
      async (format) => {
        const callbacks = recorder();
        const ad = driver.make().createAd(format, callbacks);
        ad.load();
        await driver.finishLoad();
        ad.show();
        driver.close();
        ad.load();
        await driver.finishLoad();
        expect(callbacks.events).toEqual(['loaded', 'opened', 'closed', 'loaded']);
      },
    );

    it('a rewarded ad reports the reward before it closes', async () => {
      const callbacks = recorder();
      const ad = driver.make().createAd('rewarded', callbacks);
      ad.load();
      await driver.finishLoad();
      ad.show();
      driver.earn();
      expect(callbacks.events).toEqual(['loaded', 'opened', 'earned', 'closed']);
    });

    it('showing before a load fails once instead of opening', async () => {
      const callbacks = recorder();
      driver.make().createAd('interstitial', callbacks).show();
      await jest.advanceTimersByTimeAsync(0);
      expect(callbacks.events).toEqual(['showFailed']);
    });
  });
}

function storeContract(driver: StoreDriver): void {
  describe(`${driver.name} meets the store contract`, () => {
    beforeEach(() => {
      jest.useFakeTimers();
      driver.reset();
    });
    afterEach(() => {
      driver.reset();
      jest.useRealTimers();
    });

    it('connects and lists remove_ads with a display price', async () => {
      const adapter = driver.make();
      await expect(adapter.connect()).resolves.toBeUndefined();
      const product = await adapter.fetchProduct(REMOVE_ADS_ID);
      expect(product).toEqual({ id: REMOVE_ADS_ID, displayPrice: expect.any(String) });
    });

    it('a purchase reports purchased through the listener, then it is owned', async () => {
      const adapter = driver.make();
      const updates: PurchaseUpdate[] = [];
      const off = adapter.onUpdate((u) => updates.push(u));
      const request = adapter.requestPurchase(REMOVE_ADS_ID);
      driver.buy();
      await request;
      expect(updates).toHaveLength(1);
      expect(updates[0]).toMatchObject({
        kind: 'purchased',
        purchase: { productId: REMOVE_ADS_ID, transactionId: expect.any(String) },
      });
      const owned = await adapter.ownedPurchases();
      expect(owned.purchases.map((p) => p.productId)).toContain(REMOVE_ADS_ID);
      expect(typeof owned.fromStore).toBe('boolean');
      await expect(adapter.finish(owned.purchases[0]!)).resolves.toBeUndefined();
      off();
    });

    it('a cancel reports cancelled and nothing is owned', async () => {
      const adapter = driver.make();
      const updates: PurchaseUpdate[] = [];
      adapter.onUpdate((u) => updates.push(u));
      const request = adapter.requestPurchase(REMOVE_ADS_ID);
      driver.cancel();
      await request;
      expect(updates).toEqual([{ kind: 'cancelled' }]);
      expect((await adapter.ownedPurchases()).purchases).toEqual([]);
    });
  });
}

adsContract(fakeAds);
adsContract(nativeAds);
storeContract(fakeStore);
storeContract(nativeStore);

describe('native adapter edges', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    nativeAds.reset();
    nativeStore.reset();
  });
  afterEach(() => jest.useRealTimers());

  it('a load error reports loadFailed, and a show error with no CLOSED reports showFailed once', async () => {
    const callbacks = recorder();
    const ad = nativeAds.make().createAd('interstitial', callbacks);
    ad.load();
    mockAds.instances[0]!.emit('error', { phase: 'load' });
    ad.load();
    await nativeAds.finishLoad();
    ad.show();
    // The platform declines after opening was asked: the ERROR event, then nothing more.
    mockShowing().emit('error', { phase: 'show' });
    mockShowing().emit('error', { phase: 'show' });
    expect(callbacks.events).toEqual(['loadFailed', 'loaded', 'opened', 'showFailed']);
  });

  it('a pending purchase reports pending, and AlreadyOwned reports what the store holds', async () => {
    const adapter = nativeStore.make();
    const updates: PurchaseUpdate[] = [];
    adapter.onUpdate((u) => updates.push(u));
    const first = adapter.requestPurchase(REMOVE_ADS_ID);
    mockRequest().reject({ code: 'pending' });
    await first;
    mockIap.owned.push({
      id: 'order-old',
      productId: REMOVE_ADS_ID,
      transactionId: 'tx-old',
      purchaseState: 'purchased',
    });
    const second = adapter.requestPurchase(REMOVE_ADS_ID);
    mockRequest().reject({ code: 'already-owned' });
    await second;
    await jest.advanceTimersByTimeAsync(0);
    expect(updates).toEqual([
      { kind: 'pending', productId: REMOVE_ADS_ID },
      {
        kind: 'purchased',
        purchase: expect.objectContaining({ productId: REMOVE_ADS_ID, transactionId: 'tx-old' }),
      },
    ]);
  });

  it('owned purchases skip pending ones', async () => {
    mockIap.owned.push({
      id: 'order-p',
      productId: REMOVE_ADS_ID,
      transactionId: 'tx-p',
      purchaseState: 'pending',
    });
    expect(await nativeStore.make().ownedPurchases()).toEqual({ purchases: [], fromStore: true });
  });
});
