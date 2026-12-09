# 0018. Ads and the Remove ads purchase

**Date**: 2026-12-08
**Status**: In Progress

## Summary

Blitz Deck earns money in two ways. It shows ads between matches (Google AdMob), and it offers an optional ad that doubles a match's XP. A one time purchase of $2.99 (Remove ads) stops the forced ads for good and can be restored on a new install. Ads never interrupt a match, new players see none until their second session and third match, and the app never shows Apple's tracking prompt. Google's own consent form covers ad consent where the law requires it. In Expo Go a fake ad and a fake store stand in, so most of this can be checked on your iPhone now. Real ads and real purchases wait for spec 0016's dev builds and the paid store accounts.

## Requirements

**User stories**:
- As a player, I want ads only between matches, and not too often, so that the game never feels like an ad machine.
- As a player, I want to choose to watch an ad for double XP, so that I can level up faster when I feel like it.
- As a player, I want to pay once to remove forced ads and get that back on a new phone, so that I keep what I paid for.
- As a player in the EU or UK, I want to choose how ads use my data, and change my mind later.
- As the developer, I want to check the whole flow on my iPhone before a dev build exists, and never see a real ad during tests.

**Acceptance criteria**:

*Services and sessions*
- **AC-1**: Two services wrap the SDKs. `src/services/ads.ts` is the only file that imports `react-native-google-mobile-ads`, and `src/services/purchases.ts` is the only file that imports `expo-iap`, enforced by ESLint `no-restricted-imports` (the pattern spec 0017 AC-6 uses). Each service picks an adapter (a swappable implementation behind one interface) once at load. The `native` adapter is used in dev, preview and production builds. The `fake` adapter (AC-17) is used in Expo Go (`getAppInfo().isExpoGo`), in the e2e build and in Jest. The e2e flag: `app.config.ts` sets `extra.e2eBuild = process.env.E2E_BUILD === '1'` (spec 0016), and `src/services/appInfo.ts` gains an `isE2eBuild` field that reads it through `expo-constants`. Jest gets the fake because `jest.setup.js` mocks both adapter selectors to `fake`. The native adapter loads its SDK with a lazy `require` inside the adapter, so Expo Go never touches the native module. The production variant always uses the native adapter, whatever the flag says (the selector checks the variant first, so it never throws).
- **AC-2**: Sessions. `adStore.sessions` goes up by one on a cold launch and when the app becomes active after 30 minutes or more in the background (`AppState`). `lastActiveAt` is written on every move to background and to active. A session is counted exactly once, even if `AppState` fires repeated events.
  - The cold launch is counted inside `initAds()`, which also registers the one `AppState` listener. A module level `initialized` flag makes a second call (strict mode, a hot reload) do nothing.
  - The first launch ever (`lastActiveAt` null) is session 1.
  - A force quit and reopen is a cold launch, so it counts as a new session even within 30 minutes. That is intended.
  - In Expo Go, `kvStorage` is memory only, so every reload starts again at session 1 and no forced ad ever shows without seeding from `/dev/ads` (AC-17). The AC-19 proof relies on that seeding.

*Ad consent*
- **AC-3**: Google consent (UMP, the User Messaging Platform form). On every launch, after the first screen renders, the ads service calls `requestConsentInfoUpdate` (no form) and keeps its promise. From session 2 on, the first time per session that Home gains focus with no #17 consent card pending, it awaits that promise, then calls `loadAndShowConsentFormIfRequired` once.
  - "No #17 card pending" means: Home's focus handler calls `presentConsentIfNeeded()` first. If it returned true (the card is opening), the form is skipped on this focus. Otherwise the form runs only if `!needsConsent()`, behind the same `pressed` guard.
  - A skipped focus does not use up the session's one try. Closing `/consent` refocuses Home, which is the retry point.
  - The form never shows in session 1 and never on the match screen.
  - Nothing ad related starts (no `mobileAds().initialize()`, no ad load) until `canRequestAds()` is true and `sessions >= 2`. A returning player whose consent is already stored (or who needs none) gets `canRequestAds()` true right after the info update, so in session 2 or later the SDK initializes then, without waiting for a Home focus. Ad requests set `maxAdContentRating: PG`, with no child directed or under age tag (the audience is 13 and up). No ATT: the app adds no `expo-tracking-transparency`, no `userTrackingUsageDescription` in the plugin config, no `NSUserTrackingUsageDescription`, and reads no advertising ID. `CONSENT_VERSION` (spec 0017) does not change, because UMP keeps its own answer and #17's card text is unchanged.

*Forced ads between matches*
- **AC-4**: When the player taps Rematch (`rematch-button`) or Home (`home-button`) on the results panel, a between-match ad (interstitial, a full screen ad) plays first if, and only if, all of these hold: `purchaseStore.adsRemoved` is false; `canRequestAds()` is true; `adStore.sessions >= 2`; `profile.stats.matches >= 3`; `adStore.matchesSinceAd >= 2`; `lastAdAt` is null or at least 180 000 ms ago; and an interstitial is loaded. When the ad closes, or fails to show, the original action runs (`runner.restart()` or `onHome()`). If the ad hasn't opened within 3 s of the tap, the action runs anyway. A second tap while the ad is opening does nothing. On open: `lastAdAt = now`, `matchesSinceAd = 0`. When no ad plays, nothing changes and the action runs at once.
  - Where: the wrapper sits only on the two `ResultPanel` callbacks in `src/ui/match/MatchScreen.tsx`. The pause menu's `onQuit`, the `ErrorPanel` callbacks and `PauseOverlay` call `onHome` and `restart` directly, never through it. `ResultPanel` renders only for a finished non tutorial match (it is hidden by `hideResult` and never shown for a drill), so no extra check is needed.
  - The 3 s wait: each call makes a "still wanted" token. If the timeout fires first, the token is spent and `show()` is never called for that tap. If `show()` was already called, the SDK can't cancel it, so a late ad may still open over the next screen. That is accepted as rare, and it still sets `lastAdAt`.
  - Rematch: `runner.restart()` runs only after the ad closes, so the new match and its music never start under an ad.
  - Match 3: `stats.matches` is already counted by the time the results show, so the 3rd finished match's own results can be the first to lead to an ad (`stats.matches >= 3` read at the tap).
- **AC-5**: `matchesSinceAd` goes up by one when a non tutorial match finishes. The runner gets a new optional dep, `onMatchFinished`, wired to `noteMatchFinished()`. It is called from `awardOnce` after the drill guard, on the branch that sets `s.award = 'awarded'`, so a quit, a restart mid match, a tutorial or a match with no profile never counts.
  - Loading: once the SDK is initialized (AC-3), one interstitial (only while `adsRemoved` is false) and one rewarded ad are loaded. Each is loaded again after it is shown or fails, with a retry gap that doubles from 30 s up to a 5 minute cap, and resets on a success.
  - Sound: the audio service gains `duck()` and `unduck()`. `duck()` saves the current loop gain and sets the loop and sound effects to silent. `unduck()` puts the saved gain back. The director's own `setLoopGain` calls while ducked update the saved value instead of the live one. The ads service calls `duck()` when an ad opens and `unduck()` when it closes or fails.
  - Removing ads mid load: every path that turns `adsRemoved` on (AC-8 buy, AC-9 restore, AC-10 check and listener) calls the same `onAdsRemoved()` in the ads service. That throws away a loaded interstitial, ignores the result of one still loading, cancels its retry timer and stops loading new ones. An interstitial already on screen finishes normally. `result-remove-ads` disappears at once.

*Reward ad*
- **AC-6**: The results panel shows `result-double-xp` ("Watch an ad: double XP, +N", where N is `result.award.total`) only when the result has an award with `total > 0`, `bonusClaimed` is false, `adStore.sessions >= 2`, `canRequestAds()` is true and a rewarded ad is loaded. So a new player sees no reward offer in session 1, matching the forced ads. It is never shown on tutorial results. It is never disabled or loading; it is either there or not. Tapping it shows the ad.
  - Grant moment: the grant runs on the SDK's earned reward event (`onUserEarnedReward`), not on close, so a crash or kill before close can't lose it. It runs at most once per result. Closing the ad before that event grants nothing.
  - `profileStore.awardBonus(old)` takes the current `AwardResult`, grants `old.total` again through `grant` (so level ups and unlocks happen as usual, with `level_up` and `unlock_earned` sent per spec 0017 AC-10), and returns the combined award: `lines: [...old.lines, { key: 'adBonus', xp: old.total }]`, `multiplier: old.multiplier`, `total: old.total * 2`, `xpBefore: old.xpBefore`, `levelBefore: old.levelBefore`, `xpAfter` and `levelAfter` from the new grant, `unlocked: [...old.unlocked, ...newlyUnlocked]`. The `adBonus` label ("Ad bonus") goes in `src/ui/progress/words.ts` beside the other line keys.
  - The UI then calls `matchStore.claimBonus(combined)`, which sets `result.award = combined` and `result.bonusClaimed = true`. This is the one write to `matchStore` that does not come from the runner. `ResultSummary` gains `bonusClaimed: boolean` (false in `initialMatchState` and wherever the runner builds a result). `ResultPanel` reads it from the store.
  - Display: `AwardBlock` gains an `appended` prop (true after the claim). With it, the reveal does not replay. The old lines stay as shown, the new `adBonus` line and the new total animate in, and the bar fills from the old `xpAfter`. Unlock cards and the level up burst play only for what the bonus newly crossed.
  - Every rewarded ad shown sets `lastAdAt = now` and `matchesSinceAd = 0`, so no forced ad follows it. That pushes the next forced ad to two more matches, which favours the player and is intended. The offer stays available after Remove ads is bought.

*Remove ads purchase*
- **AC-7**: One non consumable product, `remove_ads`, on both stores, priced at the $2.99 tier (set in App Store Connect and Play Console). Settings gets a Purchases group, placed before About. Its rows:
  - `setting-remove-ads` reads "Remove ads" with the store's localized price (`displayPrice` from the store, never hardcoded). It is shown only once the product has loaded.
  - The same row reads "Ads removed" with a check, not tappable, once `adsRemoved` is true, and "Purchase pending" while a purchase waits for approval.
  - `setting-restore-purchases` ("Restore purchase") is always shown.

  Feedback shows as a status line under the group (`purchase-status`, `accessibilityLiveRegion="polite"` and an `AccessibilityInfo.announceForAccessibility` call on iOS), never as a modal.
  - Lifetime: the message lives in the purchases service (`usePurchases().message`) with a `clearMessage()`. It clears after 5 s, when you leave Settings, or when a new message replaces it. The same message is never shown twice in a row.
  - A message that arrives while Settings is not open (a listener result, often mid match) is dropped. The row's own state ("Ads removed", "Purchase pending") already tells the story when you next open Settings.
- **AC-8**: Buying. Tapping `setting-remove-ads` (or `result-remove-ads`, AC-11) calls `requestPurchase` for `remove_ads`. Only one purchase or restore runs at a time, and taps during one do nothing. Outcomes:
  - **Success** (a StoreKit 2 verified transaction, or a Play purchase in the `PURCHASED` state): set `adsRemoved = true`, `purchasedAt = now` (kept if already set), `verifiedAt = now`. Then call `finishTransaction` (non consumable; on Android this acknowledges it, which must happen within 3 days or Play refunds it). Show "Ads removed" and call `onAdsRemoved()` (AC-5).
  - **Only once:** the same transaction can arrive twice (from `requestPurchase` and from the listener, or replayed at launch when unfinished). The false to true change, the "Ads removed" message and `remove_ads_purchased` happen only on the first one. Later copies only call `finishTransaction` again.
  - **Cancelled by the player:** nothing changes and no error shows.
  - **Pending:** the row reads "Purchase pending" and ads keep running. Approval arrives later through the purchase listener (AC-10).
  - **Any other error:** "The purchase didn't go through. You weren't charged.", reported to Sentry once per session (`area: 'purchases'`).
- **AC-9**: Restoring. `setting-restore-purchases` calls `getAvailablePurchases()`. If `remove_ads` is there: `adsRemoved = true`, `verifiedAt = now`, "Ads restored". If not: "No purchase to restore on this account." On an error or after a 10 s timeout: "Couldn't reach the store. Try again later." A restore never turns `adsRemoved` off.
- **AC-10**: The silent check and the listener. On every launch, after the first screen renders, the purchases service registers a purchase update listener and then quietly reads the current purchases (no sign in prompt). Results:
  - `remove_ads` found: set it on (`verifiedAt = now`), and finish any unfinished transaction.
  - A successful answer without `remove_ads` (for example after a refund): set it off, but only when all of these hold. The store connection reported ready (`initConnection` resolved), the answer came from the store and not a cache, the check started at least 60 s after launch, and the previous launch's check also said "not owned" (a `notOwnedStreak` counter in `purchaseStore`, reset by any "owned" answer). This guards against Play's empty answer before the connection is ready, and against a sandbox or Family Sharing swap. This is the only path that turns it off.
  - An error, offline, or no answer within 10 s: the saved value stays and the streak is unchanged.

  The listener applies purchases that arrive later (an approved pending purchase, a purchase made on another device) by the same success rule. While a match is being played, the state change applies at once (including `onAdsRemoved()`), but its status message is held as described in AC-7.
- **AC-11**: The results link. `result-remove-ads` (a small "Remove ads" link) shows on the results panel only when leaving that screen would play a forced ad (every AC-4 condition holds except the tap). It also shows only while the product has loaded and `adsRemoved` is false. Eligibility is read once when the results panel mounts and does not change after that (so the link never flickers with load or retry state), except that it hides at once if `adsRemoved` turns on. Its space is reserved in the layout so it never moves the Rematch and Home buttons, and it never delays them. It starts the same purchase as Settings (AC-8), with `source: 'results'`.

*Privacy choices*
- **AC-12**: `setting-ad-privacy` ("Ad privacy choices") sits in spec 0017's Privacy group and shows only when `getPrivacyOptionsRequirementStatus()` is `REQUIRED`. It opens `showPrivacyOptionsForm()`. Afterwards the service reads `canRequestAds()` again. If it turned false, loaded ads are dropped and nothing new loads (no reward offer, no forced ads) until it turns true again.

*Events*
- **AC-13**: Five events are added to the typed catalogue in `src/services/analyticsEvents.ts`. They are sent through `track()`, so they go only after a yes on #17's card:
  - `ad_shown { format: 'interstitial' | 'rewarded', placement: 'rematch' | 'home' | 'result' }`, sent when the ad opens. Interstitials use `rematch` or `home`; the reward ad always uses `result`.
  - `ad_reward_earned { xp: number }`, where `xp` is the bonus granted (`old.total`)
  - `remove_ads_viewed { source: 'settings' | 'results' }`, sent on a tap that actually starts a purchase (the product is loaded and nothing else is running), before the store sheet

  The catalogue's prop validator in `analyticsEvents.ts` gets the new enums and the `xp` number.
  - `remove_ads_purchased { source: 'settings' | 'results' }`
  - `remove_ads_restored { source: 'restore' | 'launch_check' }`, sent only when `adsRemoved` turns from false to true

  No price, transaction ID, ad unit ID or receipt is sent.

*Safety and rules*
- **AC-14**: Faults never reach the player. Every SDK call is wrapped. A throw or rejection is caught, reported to Sentry at most once per session per area (`ads` or `purchases`), and treated as "no ad" or "no answer". A failed ad never blocks navigation (AC-4), and a broken store never blocks the game. A storage fault follows the `kvStorage` rule (no throw to the UI).
- **AC-15**: Ads never interrupt play. Nothing ad related shows on the match screen while a match is being played or paused: no ad, no consent form, no status message. Interstitials start only from the results taps in AC-4, and the consent form only from Home in AC-3. A quit from the pause menu and a restart mid match never show an ad.
- **AC-16**: Config. `app.config.ts` adds the `react-native-google-mobile-ads` plugin. Per variant:
  - `production` gets the real AdMob app IDs for iOS and Android.
  - `development` and `preview` get Google's sample app IDs.

  Ad unit IDs live in `VARIANTS` too: real ones for production, and Google's test units (`TestIds`) everywhere else. A real ad unit can never load outside production. The plugin's `skAdNetworkItems` holds Google's current list (copied at build time, checked with the `google-mobile-ads-validate` skill). `expo-iap`'s plugin is added only if its docs require one for SDK 58.

*Fakes and proofs*
- **AC-17**: The fake adapters (Expo Go, the e2e build, Jest).
  - The fake ads report `canRequestAds() = true` and no privacy row.
  - The fake interstitial is a full screen modal reading "Test ad", with `fake-ad-close` enabled after 1 s.
  - The fake rewarded ad has `fake-ad-reward` (grants the reward, then closes) and `fake-ad-close` (no reward).
  - Both are "loaded" 2 s after start and after each show.
  - The fake store lists `remove_ads` at "$2.99". Its purchase sheet has `fake-store-buy`, `fake-store-pending` (approves after 5 s through the listener) and `fake-store-cancel`.
  - Restore and the launch check answer from a fake "owned" flag held in memory, so a reload loses it (like Expo Go's memory storage).
  - A dev only screen, `src/app/dev/ads.tsx`, can set `sessions`, `matchesSinceAd` and `lastAdAt`, set `stats.matches` to 3, and clear `adsRemoved`, so that pacing can be checked without playing many matches. It uses the same production redirect as the existing `src/app/dev/` screens (copy their guard, don't write a new one).
  - Every fake button (`fake-ad-close`, `fake-ad-reward`, `fake-store-buy`, `fake-store-pending`, `fake-store-cancel`) has `accessibilityRole="button"` and a label.
  - One shared contract test suite runs against both adapters (the native one on mocked SDKs), so the fake can't drift from the native interface.
- **AC-18**: Maestro. `e2e/ads.yaml` runs on the e2e build (fake adapters). It seeds eligibility from `/dev/ads`, finishes a match with a fixed seed, taps Home, sees the fake ad, closes it and lands on Home. Then it taps the reward offer on the next results, earns the reward and sees the doubled award. Then it buys Remove ads in Settings, and the next eligible exit shows no ad. Running it waits for spec 0016's e2e build. `maestro check-syntax` passes now.
- **AC-19**: Expo Go proof on the iPhone (possible now). With the fake adapters:
  - Pacing: no ad in session 1. After seeding with `/dev/ads`, an ad plays every second match and never within 3 minutes of the last one.
  - The reward offer doubles the XP shown, and no forced ad follows a reward.
  - Buy, pending, cancel and restore show the right status. After a buy, no forced ad plays, and the reward offer stays.
  - The music mutes during a fake ad and comes back after it.
- **AC-20**: Dev build proof (waits for spec 0016's Mac). On the dev build in the simulator:
  - Google test interstitial and rewarded ads show on the AC-4 and AC-6 paths.
  - In a dev only debug mode (`debugGeography: EEA` plus the device ID, never in a release build), the UMP form shows on Home in session 2, and `setting-ad-privacy` appears and reopens it.
  - The built `Info.plist` has a `GADApplicationIdentifier` and the `SKAdNetworkItems`, and no `NSUserTrackingUsageDescription`.

  Real purchase and restore tests need a sandbox account, which waits for the paid Apple account.
- **AC-21**: Launch readiness (done by #19 and #20, checked before the first store release):
  - `app-ads.txt` is published on #19's site, and that site is the developer website on both store listings.
  - Apple's privacy label and Play's Data safety form list what AdMob collects.
  - The `remove_ads` product exists in both stores at $2.99, with review notes.
  - The `google-mobile-ads-validate` checklist passes.
  - The App Store age rating and Play's target audience say 13 and up (not Families), which matches the PG ad rating and no child directed tag.
  - The Android flows (purchase request shape, acknowledge, restore with the connection ready, UMP, `androidAppId`) are checked under #20. Android runs the same code.

## Decision

**Chosen option**: Option 1: AdMob through `react-native-google-mobile-ads`, with `expo-iap` for the purchase, store verification on the device, and fake adapters for Expo Go and tests.

Two thin services in `src/services/` (ads and purchases) wrap AdMob with Google's UMP and `expo-iap`. Each has a native and a fake adapter behind one interface. Pacing and the entitlement live in two small persisted stores, and the UI reaches them only through the services. Reasoning and options: see [rationale.md](rationale.md).

**Implementation skills**:
- `admob-ads-and-consent` (`zakariaf/reactnative-skills`, `.agents/skills/admob-ads-and-consent/`): ATT parts don't apply
- `in-app-purchases` (`zakariaf/reactnative-skills`, `.agents/skills/in-app-purchases/`)
- `openiap` (`hyodotdev/openiap`, `.agents/skills/openiap/`): the expo-iap maintainers' skill, the authority on its API
- `google-mobile-ads-validate` (`google/skills`, `.agents/skills/google-mobile-ads-validate/`): the pre-launch checklist only, not its native install steps
- `react-native-mmkv` and `zustand-persist-state` (already installed) for the two stores

The spec wins wherever a skill disagrees. Read any skill script before running it.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch** (both stores persist through `kvStorage` and sanitize field by field in `migrate` and `merge`, like every store):

| Store (MMKV key) | Field | Type | Default | Notes |
|---|---|---|---|---|
| `purchaseStore` (`purchase.v1`) | `adsRemoved` | boolean | `false` | the entitlement; only AC-10's clear answer turns it off |
| | `purchasedAt` | number or null | `null` | ms, first purchase or restore |
| | `verifiedAt` | number or null | `null` | ms, last clear store answer |
| | `notOwnedStreak` | int ≥ 0 | `0` | launch checks in a row that said "not owned" (AC-10) |
| `adStore` (`ads.v1`) | `sessions` | int ≥ 0 | `0` | AC-2 |
| | `lastActiveAt` | number or null | `null` | ms, last background or active move |
| | `lastAdAt` | number or null | `null` | ms, any ad shown, forced or rewarded |
| | `matchesSinceAd` | int ≥ 0 | `0` | finished non tutorial matches since the last ad |
| `matchStore.result` (memory only, `ResultSummary`) | `bonusClaimed` | boolean | `false` | the reward ad was used on this result; set only by `claimBonus` |

There are no joins. Pacing reads `profile.stats.matches` and never writes the profile, except through `awardBonus`. A future clock step (a negative `now - lastAdAt`) counts as "3 minutes passed", so a wrong clock can't block ads forever.

**State transitions**:
- Interstitial: `idle → loading → loaded → showing → idle` (on close or fail, retry per AC-5). While `adsRemoved` is true it stays `idle`.
- Rewarded: the same, and it loads regardless of `adsRemoved`.
- Purchase UI: `idle → buying → (owned | pending | idle)`. `pending → owned` happens through the listener. `idle → restoring → idle` sets `owned` on success.
- Consent (UMP's own): `unknown → (not required | required → obtained)`. Ads start only when `canRequestAds` is true.

**Interface surface** (service functions; no network API of our own):

| Function | Inputs | Output | Key failures |
|---|---|---|---|
| `initAds()` (in `_layout.tsx`) | none | void; starts session counting and the UMP info update | SDK throws → reported, ads off for the session |
| `maybeShowConsentForm()` (Home focus) | none | `Promise<void>` | form error → reported, treated as not obtained |
| `maybeShowInterstitial(placement: 'rematch' \| 'home')` | placement | `Promise<void>`, resolves when the caller may continue | not loaded or not eligible → resolves at once; 3 s timeout |
| `useRewardedReady()` | none | boolean | none |
| `showRewarded()` | none | `Promise<'earned' \| 'closed' \| 'failed'>` | fail → `'failed'`, no grant |
| `useAdPrivacyRequired()` / `openAdPrivacyForm()` | none | boolean / `Promise<void>` | form error → reported |
| `noteMatchFinished()` (runner dep `onMatchFinished`) | none | void; `matchesSinceAd += 1` | none |
| `onAdsRemoved()` | none | void; drops and stops interstitials (AC-5) | none |
| `matchStore.claimBonus(award)` | combined `AwardResult` | void; sets `award` and `bonusClaimed` | no result → no write |
| `audio.duck()` / `audio.unduck()` | none | void (AC-5) | none |
| `initPurchases()` (in `_layout.tsx`) | none | void; listener plus silent check | AC-10 |
| `usePurchases()` | none | `{ adsRemoved, product: { displayPrice } \| null, status: 'idle' \| 'buying' \| 'pending' \| 'restoring', message: string \| null, clearMessage }` | none |
| `buyRemoveAds(source)` | `'settings' \| 'results'` | `Promise<void>` | cancel, pending, error per AC-8 |
| `restorePurchases()` | none | `Promise<void>` | AC-9 |
| `profileStore.awardBonus(old)` | the current `AwardResult` | the combined `AwardResult` (AC-6) | `old.total <= 0` → returns null, no write |

**Value sourcing**:

| Action | Value | Source |
|---|---|---|
| Interstitial eligibility | sessions, matchesSinceAd, lastAdAt | `adStore` |
| | matches played | `profile.stats.matches` (spec 0015) |
| | ads removed | `purchaseStore.adsRemoved` |
| | consent | UMP `canRequestAds()` |
| | loaded | the ads service adapter state |
| | now | `Date.now()` in the service (outside the engine, so allowed) |
| Session count | background length | `now - lastActiveAt` on the move to active |
| Reward offer label | +N | `result.award.total` (spec 0015 award) |
| Bonus grant | total | the same `result.award.total` |
| Combined award | lines, multiplier, total, xp, levels, unlocked | built by `awardBonus` from the old award plus the new grant (AC-6) |
| New copy | "Ad bonus" | `src/ui/progress/words.ts` (key `adBonus`) |
| | "Watch an ad: double XP, +N", "Remove ads" link | inline in `ResultPanel.tsx`, like its "Rematch" and "Home" labels |
| | Purchases group rows, "Ads removed", "Purchase pending", "Ad privacy choices" | exported constants and the row list in `SettingsScreen.tsx`, like `ANALYTICS_ID_HINT` and the privacy rows; asserted by its tests |
| | Every status line in AC-8 and AC-9 | exported constants in `src/services/purchases.ts`, so the service and its tests share them |
| | "Test ad", fake store labels | the fake adapter file (never shipped in production) |
| Remove ads price | "$2.99" or the local price | the store product's `displayPrice` (fake: the literal "$2.99") |
| Purchase success | owned | the StoreKit 2 verified transaction or the Play purchase state, through `expo-iap` |
| Refund | not owned | AC-10's successful query without `remove_ads` |
| Ad and app IDs | IDs | `VARIANTS` in `app.config.ts` (real in production, Google test IDs elsewhere), read through `extra` |
| Fake vs native | adapter | the production variant first (always native), then `getAppInfo().isExpoGo`, `getAppInfo().isE2eBuild`, and the Jest mock in `jest.setup.js` |
| Reward offer gate | sessions | `adStore.sessions >= 2` |
| Results link | eligibility | AC-4 predicate read once at `ResultPanel` mount |
| Refund guard | streak, connection ready, launch age | `purchaseStore.notOwnedStreak`, the `initConnection` result, time since `initPurchases()` |
| Ad privacy row | shown | UMP `getPrivacyOptionsRequirementStatus()` |
| Status messages | text, lifetime | fixed copy in this spec (AC-8, AC-9), as constants in `purchases.ts`; cleared per AC-7 |
| Event props | format, placement, source, xp | the call site (`xp` = the bonus total) |

**Timers** (all owned by the services, all cleared on unmount or teardown, and none may act after `onAdsRemoved()` for interstitials):

| Timer | Value | Cleared when |
|---|---|---|
| Interstitial open wait (AC-4) | 3 000 ms | the ad opens, or it fires and spends the token |
| Load retry gap (AC-5) | 30 s, doubling, 5 min cap | a load succeeds, `onAdsRemoved()`, or `canRequestAds()` turns false |
| Restore timeout (AC-9) | 10 000 ms | the store answers |
| Launch check timeout (AC-10) | 10 000 ms | the store answers |
| Refund guard delay (AC-10) | 60 000 ms after launch | the check runs |
| Status message (AC-7) | 5 000 ms | a new message, leaving Settings |
| Fake: close enabled (AC-17) | 1 000 ms | the modal closes |
| Fake: loaded after start or show | 2 000 ms | teardown |
| Fake: pending approval | 5 000 ms | teardown |

**Key invariants**:
- No forced ad in session 1, before 3 finished matches, within 180 s of any ad, before 2 matches since the last ad, while `adsRemoved` is true, or anywhere but the AC-4 taps.
- No reward offer and no SDK start in session 1.
- No ad SDK call before `canRequestAds()` is true. No real ad unit ID outside production.
- `adsRemoved` turns off only on a guarded "not owned" answer (AC-10), and turns on, sends its event and shows its message only once per change.
- A tap on Rematch or Home always ends in its action, within 3 s plus the ad's own length. An ad should not open over a live match; the token makes that rare, but a late native ad can't be fully ruled out (AC-4).
- The engine and bots stay pure: nothing here enters `src/engine/` or `src/bots/`. The runner gets only an optional `onMatchFinished` dep.
- The reward is granted only on the SDK's earned event, at most once per result.

**Security model**: There are no accounts and no server. Ownership is whatever the store's signed answer says on this device (StoreKit 2 verifies the signature on device, and Play reports the purchase state). A cracked copy could fake it, which is accepted for a $2.99 ads switch. No receipts, transaction IDs or ad IDs are stored or sent anywhere. The ad and app IDs are public and not secret. Privacy: AdMob gets device and ad interaction data under UMP consent where the law requires it, with no advertising ID on iOS (no ATT). #19 lists this in the privacy label and Data safety form.

**Configuration required**:
- AdMob account (yours, free). Create the app for iOS and Android, plus one interstitial and one rewarded ad unit each. The production app IDs and unit IDs go into `VARIANTS.production`. Set the UMP GDPR and US state messages in AdMob's Privacy and messaging page.
- App Store Connect and Play Console (paid accounts, near launch). Create the `remove_ads` non consumable at the $2.99 tier.
- `E2E_BUILD=1` (spec 0016) sets `extra.e2eBuild = true`.
- New packages through `npx expo install`: `react-native-google-mobile-ads`, `expo-iap`. Both are native, so the fingerprint changes and the next dev build is needed. Confirm `expo-iap` supports SDK 58 at install (unconfirmed so far).

**Critical test scenarios**:
- Happy path: session 2, 3+ matches, 2 since the last ad, more than 3 minutes since the last ad, an ad loaded: tapping Home shows the ad, then Home; counters reset; verifies **AC-4**.
- Pacing table (unit): each AC-4 condition false on its own means no ad and an immediate action. Boundary: the 3rd finished match's own results can lead to an ad, the 2nd's can't; verifies **AC-4**, **AC-5**.
- Wiring: the pause menu quit and the error panel never call the ad wrapper; a drill never calls `onMatchFinished`; verifies **AC-4**, **AC-5**, **AC-15**.
- Removing ads mid load: `onAdsRemoved()` during loading, loaded and showing drops or ignores the ad, cancels the retry, and an ad already on screen closes normally; verifies **AC-5**, **AC-8**.
- Ducking: `duck()` saves the gain, a director gain change while ducked updates the saved value, `unduck()` restores it; Rematch's restart waits for close; verifies **AC-4**, **AC-5**.
- Timeout: the ad never opens, and the action runs after 3 s; double taps do nothing; verifies **AC-4**, **AC-14**.
- Reward: earned → `awardBonus` builds the combined award (old lines plus `adBonus`, old `xpBefore`, unlocks unioned), may level up, `claimBonus` sets `bonusClaimed`, the offer hides, `AwardBlock` appends without replaying, and no forced ad on the next exit. Closing early grants nothing. No offer in session 1; verifies **AC-6**.
- Session counting: launch, 29 min background (same session), 31 min (new session), repeated active events (one count), `initAds()` called twice (one count); verifies **AC-2**.
- Duplicate purchase: the same transaction from buy and listener sets the flag, the message and the event once; verifies **AC-8**, **AC-13**.
- Refund guard: a "not owned" answer before the connection is ready, within 60 s, or on the first launch of a streak keeps `adsRemoved`; the second in a row clears it; verifies **AC-10**.
- Contract: the shared suite passes on the fake and the mocked native adapters; verifies **AC-17**.
- Consent: session 1 never shows the form; session 2 Home shows it once; ads don't load while `canRequestAds` is false; the privacy form turns them off; verifies **AC-3**, **AC-12**.
- Purchase: success, cancel, pending then approved, error, and a second tap during buying; verifies **AC-7**, **AC-8**, **AC-10**.
- Restore and silent check: found, none, an error keeps the value, a refund turns it off, a timeout keeps it; verifies **AC-9**, **AC-10**.
- During play: a purchase that arrives through the listener mid match changes state, and its message waits; no form or ad appears on the match screen; verifies **AC-10**, **AC-15**.
- Faults: an SDK throwing on every call never throws to the UI and reports once; verifies **AC-14**.
- Lint: importing either SDK outside its service fails `pnpm lint`; verifies **AC-1**.
- Config: no ATT keys, and test IDs in every non production variant (a unit test on the `app.config.ts` output); verifies **AC-3**, **AC-16**.
- Corrupt records: garbage in `purchase.v1` or `ads.v1` sanitizes to the defaults; verifies the data model.

## Build plan

Skateboard: the first slice is a usable whole with fake ads. Pacing and the reward run end to end on the iPhone in Expo Go. The store comes next, then the real SDKs, which can be written now but only proven on a dev build.

1. **Stores and sessions.** `adStore` and `purchaseStore` per the data model, with sanitizing `migrate` and `merge`, session counting from `AppState`, and unit tests; satisfies **AC-2**.
2. **Ads service with the fake adapter.** `src/services/ads.ts` (the interface, the fake adapter, pacing, the "still wanted" token, load and retry, `onAdsRemoved()`), `duck()`/`unduck()` in the audio service, the `isE2eBuild` reader and the `jest.setup.js` mock, `onMatchFinished` wired through the `useMatchRunner` deps, and `maybeShowInterstitial` in front of only the `ResultPanel` callbacks in `MatchScreen`. Add the fake ad modal, `/dev/ads` and the contract test suite; satisfies **AC-1**, **AC-4**, **AC-5**, **AC-14**, **AC-15**, **AC-17**.
3. **Reward ad.** `profileStore.awardBonus`, `bonusClaimed` on `ResultSummary`, `matchStore.claimBonus`, the `adBonus` word, `AwardBlock`'s `appended` mode, and `result-double-xp` on `ResultPanel`, with tests; satisfies **AC-6**.
4. **Purchases with the fake store.** `src/services/purchases.ts` (interface, fake adapter, listener, silent check, one at a time guard), the Settings Purchases group with the status line, and `result-remove-ads`, with tests; satisfies **AC-7**, **AC-8**, **AC-9**, **AC-10**, **AC-11**, **AC-15**.
5. **Events.** The five events in the catalogue and at their call sites, with tests; satisfies **AC-13**.
6. **Expo Go proof.** Run AC-19 on the iPhone; satisfies **AC-19**.
7. **Native adapters.** `npx expo install react-native-google-mobile-ads expo-iap`. Add the native adapters (UMP flow, initialize, load and show, privacy row; `expo-iap` purchase, finish, restore, listener), the plugin config and `VARIANTS` IDs (Google test IDs now), the `skAdNetworkItems`, and the ESLint rule. Add a unit test on the config output. It compiles and the tests pass on mocks; satisfies **AC-1**, **AC-3**, **AC-5**, **AC-12**, **AC-16**.
8. **Accounts (you).** A free AdMob account with the app, units and privacy messages, then paste the production IDs. The store products wait for the paid accounts near launch; satisfies **AC-16**, **AC-21** (part).
9. **Maestro.** `e2e/ads.yaml` plus `maestro check-syntax`; running it waits for spec 0016; satisfies **AC-18**.
10. **Dev build proof and launch readiness.** AC-20 on the new Mac's dev build. AC-21 runs with #19 and #20 before the first release; satisfies **AC-20**, **AC-21**.

## Consequences

**Positive**:
- Two income streams with a gentle pace, and an honest purchase that players can restore.
- No vendor fees, no server and no tracking prompt. The privacy label stays lighter than with ATT.
- The fake adapters mean pacing, the reward and the purchase flow can be checked on the iPhone now, and Maestro stays deterministic with no real ads in tests.
- The service and port pattern matches `analytics.ts`, so the SDKs stay contained and swappable (for example to mediation later).

**Negative / tradeoffs**:
- No ATT means lower iOS ad income than with the advertising ID allowed.
- Verifying on the device can be fooled by a cracked copy, which is accepted for a $2.99 product.
- Two native packages change the fingerprint. Real ads, UMP and purchases can't be proven until spec 0016's Mac, and real purchases not until the paid Apple account.
- AdMob needs `app-ads.txt` on a website, which makes #19's site a launch blocker for ad income.
- The fake adapters are code that must be kept in step with the native ones (the shared interface and tests keep them honest).

**Neutral**:
- `CONSENT_VERSION` stays at 1. #17's card is unchanged.
- spec 0017's data inventory gains the AdMob rows, for #19.
- Android uses the same code and product ID. Its checks join #20's parked Android list.

## Follow-up

- [ ] Sync `AGENTS.md` (`/sync`): add the four new skills to `## Agent skills`, and "AdMob MCP (community): skipped for now" to the MCP line. Add a rule that `react-native-google-mobile-ads` and `expo-iap` are imported only in their services.
- [ ] Spec 0001: its "Ads & purchases" row and the #18 Follow-up (RevenueCat vs `expo-iap`) are settled here: `expo-iap`.
- [ ] Spec 0017: tick its #18 Follow-up (UMP and ATT handled here: UMP yes, ATT no) and add AdMob to its data inventory.
- [ ] #19: publish `app-ads.txt` on the legal site, list AdMob in the privacy label and Data safety, and add review notes for the purchase.
- [ ] #20: add the Android checks for ads and the purchase to the parked Android list (AC-21); confirm the e2e build sets `extra.e2eBuild`.
- [ ] #19: set the age rating and Play target audience to 13 and up, not Families (AC-21).
- [ ] Spec 0015 and the `matchStore` comment: note that `claimBonus` is the one write that does not come from the runner.
- [ ] Confirm at install: `expo-iap` on SDK 58, the plugin keys `delayAppMeasurementInit` and the `TestIds` export, and whether `expo-iap` needs a config plugin.
- [ ] Revisit mediation (more ad networks through AdMob) only once there is real traffic to measure.
