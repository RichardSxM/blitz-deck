// Spec 0018 AC-1, AC-17: the one interface both store adapters (native `expo-iap` and the fake)
// meet. Type only, so neither adapter imports the other.

/** AC-7: the one product, a non consumable on both stores. */
export const REMOVE_ADS_ID = 'remove_ads';

export interface StoreProduct {
  id: string;
  /** The store's localized price, never hardcoded (AC-7). */
  displayPrice: string;
}

/** A purchase the store reports. `raw` is the adapter's own object, passed back to `finish`. */
export interface StorePurchase {
  productId: string;
  transactionId: string;
  raw: unknown;
}

/** What a purchase attempt or the listener reports (AC-8, AC-10). */
export type PurchaseUpdate =
  | { kind: 'purchased'; purchase: StorePurchase }
  | { kind: 'pending'; productId: string }
  | { kind: 'cancelled' }
  | { kind: 'error'; error: unknown };

export interface OwnedAnswer {
  purchases: StorePurchase[];
  /** AC-10: the answer came from the store, not a cache. */
  fromStore: boolean;
}

export interface PurchasesAdapter {
  readonly kind: 'native' | 'fake';
  /** `initConnection`. Resolves once the store connection is ready. */
  connect(): Promise<void>;
  fetchProduct(id: string): Promise<StoreProduct | null>;
  /**
   * `requestPurchase`. Outcomes arrive through `onUpdate`; a cancel or a store error is
   * reported there too, so this resolves rather than rejects for them.
   */
  requestPurchase(id: string): Promise<void>;
  /** `getAvailablePurchases`, with no sign in prompt. */
  ownedPurchases(): Promise<OwnedAnswer>;
  /** `finishTransaction` as a non consumable (on Android this acknowledges it). */
  finish(purchase: StorePurchase): Promise<void>;
  /** The purchase update listener. Returns an unsubscribe. */
  onUpdate(listener: (update: PurchaseUpdate) => void): () => void;
}
