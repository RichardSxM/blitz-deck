# 0018. Ads and the Remove ads purchase: rationale

## Context

Blitz Deck is free, and scope #18 is how it earns money: ads between matches, optional reward ads, and a one time purchase that removes ads. The done bar asks that ads never interrupt a match, the purchase works at once and restores on reinstall, and the store rules for ads and purchases are met. Spec 0017 handed this feature Google's consent form (UMP) and Apple's tracking prompt (ATT) (basis: spec 0017 Follow-up). Spec 0001 left the ad SDK and the choice between RevenueCat and `expo-iap` open (basis: spec 0001, "Ads & purchases").

Forces:
- **Player trust.** It's a casual arcade game still building an audience. Ads that come too early or too often drive players away before they're hooked.
- **Law and store rules.** EEA, UK and some US state players need an ad consent choice before ads load, and a way to change it later. Apple requires a restore control for a non consumable (basis: App Store guideline 3.1.1). Ads must suit the age rating (13 and up) (basis: guideline 2.5.18). AdMob requires `app-ads.txt` on a developer site.
- **Money.** Free tiers only and no billed services. There's no backend, and one solo developer runs it.
- **Machine.** No new Mac and no paid Apple account. Ad and purchase SDKs are native code that Expo Go doesn't include, so only JavaScript can be checked on the iPhone now (basis: `AGENTS.md`, the dev machine limits).
- **Architecture.** Native SDKs are wrapped in `src/services/`, the engine stays pure, and Maestro targets `testID`s and must stay deterministic (basis: `AGENTS.md` Rules).

Not deciding leaves the game with no income path, and #19's privacy disclosures can't be finished.

## Options considered

### Option 1: AdMob plus `expo-iap`, store verification on the device (chosen)

AdMob through Invertase's `react-native-google-mobile-ads` (Expo plugin, New Architecture, UMP built in), and `expo-iap` for one non consumable, trusting the store's signed answer on the device.
**Pros**: free with no fees ever; the biggest ad pool; UMP is in the same SDK; `expo-iap` is the first option in Expo's purchases guide; no server.
**Cons**: no server check of receipts, so a cracked copy can fake ownership; you handle refunds and edge cases yourself; `expo-iap` support for SDK 58 is unconfirmed until install.

### Option 2: AdMob plus RevenueCat

The same ads, with `react-native-purchases`. Receipts are checked on RevenueCat's server, and RevenueCat tracks entitlements.
**Pros**: strong receipt checks, refund handling and a dashboard; widely used with Expo.
**Cons**: a vendor and account to keep; free only up to $2.5k of monthly revenue, then 1%, which conflicts with the free only rule; a lot of machinery for one $2.99 switch.

### Option 3: AppLovin MAX (mediation) plus `expo-iap`

MAX's React Native SDK, with several ad networks bidding against each other.
**Pros**: often more ad income at scale, through competition.
**Cons**: no official Expo config plugin, so you rely on community plugins; it needs a separate consent setup; mediation tuning only pays off with real traffic.

### Option 4: Purchase only, no ads

Sell the game or a cosmetic pack, and show no ads.
**Pros**: the cleanest experience, with no consent form and a minimal privacy label.
**Cons**: a free casual game with no ads earns almost nothing until it's large, and it drops the reward ad that players like. The scope asks for ads.

## Rationale

Player trust and the free only budget decide it. AdMob with Invertase's SDK is the boring, proven path for Expo games, and it brings Google's consent form in the same package, which settles the law force with no second vendor (basis: Invertase Expo install docs; Google's UMP guide for React Native). For a single $2.99 non consumable, `expo-iap` with StoreKit 2's verified transactions is enough. RevenueCat's server check is worth its vendor and its eventual fee only when subscriptions or fraud make it so (basis: Expo's in-app purchases guide; RevenueCat pricing). MAX's mediation is a scale optimization for later.

Skipping ATT keeps spec 0017's "no tracking" promise and the lighter privacy label. The iOS income cost is real but modest, because most players decline the prompt anyway. The pacing rules come from your answers: second session, 3 matches, every second match, 3 minutes apart, and a reward resets the clock. They are kind to new players, and they make the purchase feel like a convenience rather than a ransom.

The fake adapters answer the machine force. They let the pacing, the reward and the purchase flow be built and checked in Expo Go now, and they keep Maestro deterministic later. The shared interface keeps the native adapters honest.

### Landscape check (2026-12-08)

- `react-native-google-mobile-ads` 17.5.0 (published 2026-12-03): Expo config plugin with `androidAppId`, `iosAppId`, `skAdNetworkItems` and `userTrackingUsageDescription`. Needs the New Architecture and RN 0.86+, and does not run in Expo Go. UMP functions confirmed: `requestConsentInfoUpdate`, `loadAndShowConsentFormIfRequired`, `canRequestAds`, `getPrivacyOptionsRequirementStatus`, `showPrivacyOptionsForm`. Not yet confirmed: `delayAppMeasurementInit`, `TestIds`.
- `expo-iap` 6.7.2 (published 2026-12-01): `requestPurchase`, `finishTransaction` (non consumable by default), `getAvailablePurchases` for restore. Not yet confirmed: SDK 58 support, the StoreKit 2 and Play Billing versions, verification on the device.
- `react-native-purchases` 12.1.0: free up to $2.5k of monthly tracked revenue, then 1%.
- `react-native-iap` 17.6.2 is still published, from the same OpenIAP team. `expo-iap` is their Expo path.
- Android: a non consumable must be acknowledged within 3 days, or Play refunds it.

## References

**Project sources**:
- `AGENTS.md`: Rules (services wrap native SDKs, engine purity, `testID`s), and the free only budget
- Spec 0001: the "Ads & purchases" row and the #18 Follow-up
- Spec 0015: `profile.stats.matches` and the award `grant` path
- Spec 0016: the e2e build (`E2E_BUILD=1`) and the dev build timeline
- Spec 0017: the consent record, the `CONSENT_VERSION` rule, the analytics catalogue and the service pattern
- Installed skills: `admob-ads-and-consent`, `in-app-purchases`, `openiap`, `google-mobile-ads-validate`
- Cached research: `docs/.agent-cache/tool-discovery/ads-iap.md`, `docs/.agent-cache/tool-discovery/ads-iap-skills.md`

**Practices & standards**:
- Ports and adapters (one interface, a native and a fake implementation)
- Frequency capping and a grace period for new players in casual mobile ads
- App Store Review Guidelines 3.1.1 (restore) and 2.5.18 (ads)

**Links** (checked during the 2026-12-08 landscape check):
- Invertase, Expo installation: https://docs.page/invertase/react-native-google-mobile-ads/installation/expo
- Invertase, overview and requirements: https://docs.page/invertase/react-native-google-mobile-ads
- Google, AdMob privacy and UMP for React Native: https://developers.google.com/admob/react-native/privacy
- Expo, in-app purchases guide: https://docs.expo.dev/guides/in-app-purchases/
- expo-iap, purchases guide: https://hyochan.github.io/expo-iap/guides/purchases
- RevenueCat pricing: https://www.revenuecat.com/pricing
- AdMob, app-ads.txt: https://support.google.com/admob/answer/9363762
- App Store Review Guidelines: https://developer.apple.com/app-store/review/guidelines/
- AppLovin MAX for React Native: https://support.applovin.com/en/max/react-native/overview/integration
