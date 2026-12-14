// Spec 0018, Data model sketch and AC-2: the ad pacing and entitlement records. Garbage in either
// record sanitizes field by field to the defaults; a session counts on a cold launch and after 30
// minutes or more in the background, once.
import { AD_KEY, adStore, defaultAds, sanitizeAds, SESSION_GAP_MS } from '@/stores/adStore';
import { setKeyValueForTests } from '@/stores/persist';
import {
  defaultPurchase,
  PURCHASE_KEY,
  purchaseStore,
  sanitizePurchase,
} from '@/stores/purchaseStore';

function memory(): Map<string, string> {
  const map = new Map<string, string>();
  setKeyValueForTests({
    getString: (key) => map.get(key),
    set: (key, value) => void map.set(key, value),
    remove: (key) => map.delete(key),
  });
  return map;
}

beforeEach(() => {
  memory();
  adStore.setState({ ...defaultAds });
  purchaseStore.setState({ ...defaultPurchase });
});

describe('sanitizing', () => {
  it.each([undefined, null, 'x', 42, [], { sessions: -1, lastAdAt: 'soon', matchesSinceAd: NaN }])(
    'ads.v1 %p falls back to the defaults',
    (stored) => {
      expect(sanitizeAds(stored)).toEqual(defaultAds);
    },
  );

  it('keeps each good ads field on its own', () => {
    expect(
      sanitizeAds({ sessions: 3.7, lastActiveAt: 5, lastAdAt: 'x', matchesSinceAd: 2 }),
    ).toEqual({ sessions: 3, lastActiveAt: 5, lastAdAt: null, matchesSinceAd: 2 });
  });

  it.each([undefined, null, 'x', { adsRemoved: 'yes', purchasedAt: -5, notOwnedStreak: -1 }])(
    'purchase.v1 %p falls back to the defaults',
    (stored) => {
      expect(sanitizePurchase(stored)).toEqual(defaultPurchase);
    },
  );

  it('keeps each good purchase field on its own', () => {
    expect(
      sanitizePurchase({
        adsRemoved: true,
        purchasedAt: 10,
        verifiedAt: null,
        notOwnedStreak: 1.9,
      }),
    ).toEqual({ adsRemoved: true, purchasedAt: 10, verifiedAt: null, notOwnedStreak: 1 });
  });

  it('a broken saved record rehydrates to the defaults without throwing', async () => {
    const map = memory();
    map.set(AD_KEY, JSON.stringify({ state: { sessions: 'lots' }, version: 1 }));
    map.set(PURCHASE_KEY, '{not json');
    await adStore.persist.rehydrate();
    await purchaseStore.persist.rehydrate();
    expect(adStore.getState().sessions).toBe(0);
    expect(purchaseStore.getState().adsRemoved).toBe(false);
  });

  it('saves under ads.v1 and purchase.v1', () => {
    const map = memory();
    adStore.getState().noteLaunch(1000);
    purchaseStore.getState().markOwned(2000);
    expect(JSON.parse(map.get(AD_KEY)!).state).toEqual({
      sessions: 1,
      lastActiveAt: 1000,
      lastAdAt: null,
      matchesSinceAd: 0,
    });
    expect(JSON.parse(map.get(PURCHASE_KEY)!).state).toMatchObject({
      adsRemoved: true,
      purchasedAt: 2000,
    });
  });
});

describe('sessions (AC-2)', () => {
  const t0 = 1_000_000;

  it('the first launch ever is session 1, and every cold launch adds one', () => {
    adStore.getState().noteLaunch(t0);
    expect(adStore.getState().sessions).toBe(1);
    adStore.getState().noteLaunch(t0 + 60_000);
    expect(adStore.getState().sessions).toBe(2);
  });

  it('29 minutes away is the same session; 31 minutes is a new one', () => {
    const ads = adStore.getState();
    ads.noteLaunch(t0);
    ads.noteBackground(t0 + 1000);
    ads.noteActive(t0 + 1000 + 29 * 60_000);
    expect(adStore.getState().sessions).toBe(1);
    ads.noteBackground(t0 + 2_000_000);
    ads.noteActive(t0 + 2_000_000 + 31 * 60_000);
    expect(adStore.getState().sessions).toBe(2);
  });

  it('repeated active events count once', () => {
    const ads = adStore.getState();
    ads.noteLaunch(t0);
    ads.noteBackground(t0);
    ads.noteActive(t0 + SESSION_GAP_MS);
    ads.noteActive(t0 + SESSION_GAP_MS + 10);
    ads.noteActive(t0 + SESSION_GAP_MS + 20);
    expect(adStore.getState().sessions).toBe(2);
  });

  it('a clock that went back counts as no gap', () => {
    const ads = adStore.getState();
    ads.noteLaunch(t0);
    ads.noteActive(t0 - SESSION_GAP_MS * 2);
    expect(adStore.getState().sessions).toBe(1);
  });
});

describe('pacing fields', () => {
  it('an ad resets the matches since the last ad and stamps the time', () => {
    const ads = adStore.getState();
    ads.noteMatchFinished();
    ads.noteMatchFinished();
    expect(adStore.getState().matchesSinceAd).toBe(2);
    ads.noteAdShown(5000);
    expect(adStore.getState()).toMatchObject({ matchesSinceAd: 0, lastAdAt: 5000 });
  });
});

describe('the entitlement', () => {
  it('markOwned reports only the false to true change and keeps the first purchase time', () => {
    const s = purchaseStore.getState();
    expect(s.markOwned(100)).toBe(true);
    expect(purchaseStore.getState().markOwned(200)).toBe(false);
    expect(purchaseStore.getState()).toMatchObject({
      adsRemoved: true,
      purchasedAt: 100,
      verifiedAt: 200,
    });
  });

  it('an owned answer resets the not owned streak', () => {
    purchaseStore.getState().setNotOwnedStreak(1);
    purchaseStore.getState().markOwned(100);
    expect(purchaseStore.getState().notOwnedStreak).toBe(0);
  });
});
