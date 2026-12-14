// Spec 0018 AC-1, AC-17: the one interface both ads adapters (native AdMob and the fake) meet.
// Type only, so neither adapter imports the other.

export type AdFormat = 'interstitial' | 'rewarded';

/** What Google's consent (UMP) says right now. The fake always allows ads and needs no row. */
export interface AdConsent {
  canRequestAds: boolean;
  /** AC-12: `getPrivacyOptionsRequirementStatus()` is `REQUIRED`. */
  privacyOptionsRequired: boolean;
}

/** The ad events the service listens to, one set per ad. */
export interface AdCallbacks {
  onLoaded(): void;
  onLoadFailed(error: unknown): void;
  onOpened(): void;
  onClosed(): void;
  onShowFailed(error: unknown): void;
  /** Rewarded only: the SDK's earned reward event (AC-6), which may come before close. */
  onEarned(): void;
}

/** One reusable ad: load it, show it once loaded, load it again after. */
export interface AdHandle {
  load(): void;
  show(): void;
}

export interface AdsAdapter {
  readonly kind: 'native' | 'fake';
  /** AC-3: `requestConsentInfoUpdate`, no form. */
  requestConsentInfo(): Promise<AdConsent>;
  /** AC-3: `loadAndShowConsentFormIfRequired`. */
  showConsentFormIfRequired(): Promise<AdConsent>;
  /** AC-12: `showPrivacyOptionsForm`, then the consent read again. */
  showPrivacyOptionsForm(): Promise<AdConsent>;
  /** AC-3: `mobileAds().initialize()` with the PG content rating. */
  initialize(): Promise<void>;
  createAd(format: AdFormat, callbacks: AdCallbacks): AdHandle;
}
