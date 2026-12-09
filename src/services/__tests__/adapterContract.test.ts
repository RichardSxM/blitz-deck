// Spec 0018 AC-17: one contract suite for every ads and store adapter, so the fakes can't drift
// from the native interface. Each adapter brings a driver that plays the user's part (closing an
// ad, earning a reward, choosing in the store sheet); the assertions are shared.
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
import {
  REMOVE_ADS_ID,
  type PurchasesAdapter,
  type PurchaseUpdate,
} from '@/services/purchasesPort';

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

    it('showing before a load fails instead of opening', () => {
      const callbacks = recorder();
      driver.make().createAd('interstitial', callbacks).show();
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
storeContract(fakeStore);
