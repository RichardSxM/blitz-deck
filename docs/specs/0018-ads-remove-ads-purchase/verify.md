# Verify: ads & remove ads purchase · spec 0018 · updated 2026-12-09
_Steps derived from spec 0018 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

Build notes that change how some steps read (to settle in the spec with `/architect`):
- The "Ad bonus" label lives in `src/ui/theme/tokens.ts` (`progressWords.lines.adBonus`), beside the other XP line labels, not in `words.ts`.
- The event catalogue is checked by types only; there is no runtime check of event props.
- A purchase the listener delivers with no known starting point is sent as `remove_ads_purchased` with `source: 'settings'`.
- "Already owned" from the store is applied as a restore (the owned purchase is read and applied), not shown as an error.
- The native store adapter passes each failure on once per request, because `expo-iap` can report one failure twice (the error event and the rejected request).
- Every variant, production included, runs Google's sample AdMob IDs until your AdMob account exists.

## UI / manual (iPhone, Expo Go: `pnpm start:go`, fake ads and fake store)
Expo Go keeps storage in memory, so every reload starts at session 1 with no matches. Seed from Home › "Open ad pacing" (`/dev/ads`) when a step says so.

- [ ] Fresh start, finish two matches, tap Home each time → no ad, no reward offer, no Remove ads link (session 1) → AC-4, AC-6, AC-11
- [ ] Open ad pacing, tap "Make the next exit show an ad", Home, finish a match → the results show the Remove ads link below the buttons, and the buttons sit where they always do → AC-11
- [ ] Tap Home → the fake ad covers the screen, the music goes quiet, Close enables after about 1 s; close it → Home, and the music comes back → AC-4, AC-5
- [ ] Finish one more match and tap Home → no ad (only 1 match since the last one) → AC-4
- [ ] Seed again but keep the last ad (tap only "2 matches since the last ad"), finish a match within 3 minutes of the last ad, tap Home → no ad → AC-4
- [ ] Tap Rematch on an eligible result → the ad plays first, then the new match deals → AC-4
- [ ] During a match, pause, then quit or restart → no ad, no consent form, no status message → AC-15
- [ ] On a session 2 result with XP, "Watch an ad: double XP, +N" shows with N equal to the award total; tap it, earn the reward → the "Ad bonus" line joins the award and the total doubles; the offer is gone → AC-6
- [ ] Tap Home right after the reward → no forced ad follows it → AC-4, AC-6
- [ ] Watch the reward ad but close it without earning → no bonus, the offer stays → AC-6
- [ ] Settings › Purchases shows "Remove ads" with $2.99, and "Restore purchases"; Privacy shows "Ad privacy" → AC-7, AC-12
- [ ] Tap Remove ads › Cancel → nothing changes, no error message → AC-8
- [ ] Tap Remove ads › "Ask to buy (pending)" → the row reads "Purchase pending"; about 5 s later it reads "Ads removed" with a check, and the status says "Ads removed" → AC-8, AC-10
- [ ] Open ad pacing › "Clear Remove ads", back to Settings › Restore purchases → "Ads restored", and the row reads "Ads removed" again → AC-9
- [ ] Reload (the fake store forgets), Restore purchases → "No purchase to restore on this account." → AC-9
- [ ] Buy Remove ads, seed eligibility, finish a match → no Remove ads link; tap Home → no ad; a session 2 result still offers the reward → AC-8, AC-11, AC-6
- [ ] Buy from the results link → the same sheet opens, and the link hides at once on success → AC-11
- [ ] VoiceOver on: the purchase status is announced; every new row and button reads its label and role → AC-7

## Value sourcing (vary the input, check the output)
- [ ] Pacing gate: change one field at a time on `/dev/ads` (sessions 1, matches 2, since the last ad 1, a recent last ad) → each alone stops the ad → `adStore` fields and `profile.stats.matches`
- [ ] Session count: background the app for 30 minutes or more, come back → the sessions number on `/dev/ads` goes up by one; under 30 minutes it stays → `SESSION_GAP_MS`, AppState
- [ ] Reward size: N on the offer equals the award total on that result → `result.award.total`
- [ ] Price: the row shows the store's display price (fake: $2.99) → `fetchProduct` display price
- [ ] Ad units: a preview or development build uses Google's test units; production uses the IDs in `app.config.ts` `VARIANTS` → `extra.adUnits[Platform.OS]`
- [ ] Events (with a yes on #17's card and `pnpm start:go:analytics`): `ad_shown` with its placement, `ad_reward_earned` with the bonus XP, `remove_ads_viewed`, `remove_ads_purchased` and `remove_ads_restored` with their source → `track()` and the AC-13 catalogue

## Commands
- [ ] `pnpm check` → lint (zero warnings), Prettier and typecheck pass → AC-1
- [ ] `pnpm test` → every suite passes → AC-14, AC-17
- [ ] `npx jest src/services/__tests__/adapterContract` → the fake and native adapters (native on mocked SDKs) pass the same contract → AC-17
- [ ] `npx jest src/__tests__/appConfig` → no tracking keys in any variant, Google sample IDs outside production, the plugin and SKAdNetwork list present → AC-3, AC-16
- [ ] Put `import mobileAds from 'react-native-google-mobile-ads'` in any file under `src/ui/` and run `pnpm lint` → it fails; remove it → AC-1
- [ ] `maestro check-syntax e2e/ads.yaml` → passes now; with the e2e build (#20): `maestro test e2e/ads.yaml` passes → AC-18
- [ ] Dev build in the simulator (#20): Google test interstitial and rewarded ads show on the same paths; the UMP form shows from session 2 with `EXPO_PUBLIC_ADS_DEBUG_DEVICE` set → AC-20
- [ ] After #20's prebuild: the iOS `Info.plist` has `GADApplicationIdentifier` and the SKAdNetwork items, and no `NSUserTrackingUsageDescription` → AC-3, AC-16
- [ ] Before the first release: production AdMob IDs pasted, `remove_ads` set up at $2.99 in both stores, sandbox buy and restore pass → AC-21

## Acceptance-criteria coverage
- AC-1: lint command, `adapterContract.test.ts` · AC-2: `adStores.test.ts` · AC-3: `appConfig.test.ts`, `homeRoute.test.tsx`, dev build step · AC-4: pacing steps, `ads.test.ts`, `resultAds.test.tsx` · AC-5: music step, `audioService.test.ts` · AC-6: reward steps, `awardBonus.test.ts`, `reveal.test.tsx` · AC-7: Settings steps, `purchasesGroup.test.tsx` · AC-8: buy steps, `purchases.test.ts` · AC-9: restore steps, `purchases.test.ts` · AC-10: pending step, `purchases.test.ts` · AC-11: results link steps, `resultAds.test.tsx` · AC-12: privacy row, `purchasesGroup.test.tsx` · AC-13: events step · AC-14: `ads.test.ts`, `purchases.test.ts` · AC-15: pause step, `runnerAds.test.ts` · AC-16: `appConfig.test.ts`, ad units step · AC-17: contract command, `devAdsRoute.test.tsx` · AC-18: Maestro command · AC-19: the Expo Go run above · AC-20: dev build step · AC-21: release step
