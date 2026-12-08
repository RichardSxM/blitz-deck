# Verify: analytics & crash reporting · spec 0017 · updated 2026-12-08
_Steps derived from spec 0017 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

Build notes that change how two steps read (to settle in the spec with `/architect`):
- The PostHog client is created only after a yes, so nothing at all reaches PostHog before one (not even its startup config request).
- PostHog's `reset()` keeps the event queue, so a "no" empties the queue first, and with no client running it deletes PostHog's saved keys.

## UI / manual (iPhone, Expo Go: `pnpm start:go:analytics`)
- [ ] Fresh start (Expo Go memory storage, so any reload is fresh) → the consent card shows over Home before anything can be tapped; Play, the picker, How to play and Settings do nothing behind it → AC-1
- [ ] The card reads "Help make Blitz Deck better?", the body, then the crash line; "Sure" and "No thanks" look the same; there is no Privacy policy link (no URL yet) → AC-1
- [ ] Android only (later, with #20): hardware back on the card does nothing → AC-1
- [ ] Tap "No thanks" → the card closes and the menu music keeps playing; Settings › Privacy shows Share gameplay stats off, Send crash reports on, no Analytics ID row → AC-2, AC-4
- [ ] Reload, then tap "Sure" → Settings › Privacy shows the toggle on and an Analytics ID you can select → AC-2, AC-4
- [ ] Toggle Share gameplay stats off, then on → the ID row hides, then shows a different ID → AC-4, AC-13
- [ ] Toggle Sound effects, Music, Haptics → each plays `tap`; the two privacy toggles play `tap` too → AC-4, AC-11
- [ ] With "Sure", play one Classic match, then background the app → within a minute the test project shows `analytics_enabled`, `$screen` home, `match_started`, `match_ended` (the next foreground shows `Application Opened`) → AC-19, AC-8, AC-11
- [ ] Turn the toggle off, play another match, background → nothing new arrives in the test project → AC-19, AC-13
- [ ] Quit a match from the pause overlay → one `match_ended` with `result` quit, `reason` quit, and a `duration_ms` that leaves the pause out → AC-8
- [ ] Finish a match and Rematch → the first match has one `match_ended` (win or loss); the Rematch only adds a new `match_started` → AC-8
- [ ] Open How to play, finish a drill → `tutorial_drill_started` and `tutorial_drill_finished` with mode replay, and `$screen` how_to_play → AC-9, AC-11
- [ ] Reach a new level → one `level_up` and one `unlock_earned` per unlock → AC-10
- [ ] Open the character picker and pick one → `character_picker_opened`, then `character_picked` with your pick → AC-11
- [ ] Turn Send crash reports off, then fire the dev screen's test error → nothing reaches Sentry; turn it on and fire again → it arrives → AC-5

## Value sourcing (vary the input, check the output)
- [ ] Card shows: answer "No thanks", reload on a dev build → no card. Set the record to a yes at version 0 (dev tools or test) → the card shows again → `needsConsent()` over the record and `CONSENT_VERSION`
- [ ] Privacy link: set `LEGAL_URLS.privacy` to an `https` URL → the link shows and opens it; `null` → no link → `LEGAL_URLS.privacy` and `isLegalUrl`
- [ ] `consentVersion` and `answeredAt`: after "Sure", the saved `privacy` record holds version 1 and the tap time → `CONSENT_VERSION`, `Date.now()`
- [ ] Project key: a `preview` build sends to the test project, `production` to the production project, `development` sends nothing; `EXPO_PUBLIC_POSTHOG_KEY` overrides → `extra.posthogKey`
- [ ] Host: events arrive in the EU project (`eu.i.posthog.com`) → constant host
- [ ] Dev send: Expo Go with `pnpm start:go` (no flag) logs `[analytics] …` and sends nothing; `pnpm start:go:analytics` sends → `EXPO_PUBLIC_ANALYTICS_SEND`
- [ ] `engine_version` is on every event and equals `ENGINE_VERSION` (7) → `src/engine/version.ts`
- [ ] `match_started` `mode`, `seats`, `difficulty`, `seed` match the setup you chose; `character` is your resolved character (Random shows a real id; Classic shows none) → runner setup, seed and engine state
- [ ] `match_ended` `result` and `placing` match the result panel; `reason` matches how it ended; `duration_ms` matches the match time on the panel → `matchOver`, or the quit path
- [ ] `match_ended` stats match the result panel's lines (cards played, chains, slams…) → `matchOver.stats[0]` or the live stats
- [ ] Tutorial events carry the drill, scene and mode of the matching breadcrumb → the director's crumb data
- [ ] `level_up` and `unlock_earned` match the award card's levels and unlocks; `source` is tutorial for the tutorial award → `AwardResult` and the award kind
- [ ] `setting_changed` carries the toggled setting and its new value → `settingsStore`
- [ ] `$screen` names follow the table; `/tutorial` without `replay=1`, `/match`, `/consent` and dev routes send none → `usePathname()` and `replay`
- [ ] The Analytics ID row shows the same distinct ID PostHog shows for those events → `analyticsId()`
- [ ] The crash toggle state survives a restart on a dev build → `privacyStore.crashReports`

## Commands
- [ ] `pnpm check` → lint (zero warnings), Prettier and typecheck pass → AC-6, AC-14
- [ ] `pnpm test` → every suite passes, arena included → AC-14
- [ ] Put `import PostHog from 'posthog-react-native'` in any file under `src/ui/` and run `pnpm lint` → it fails with the spec 0017 message; remove it → AC-6
- [ ] `npx jest src/services/__tests__/analyticsQueue` → a "no" drops queued events and a later yes uses a new ID (real SDK) → AC-13
- [ ] `grep -n -i "tracking-transparency\|NSUserTrackingUsageDescription\|advertising\|AD_ID" package.json app.config.ts` → no matches → AC-18
- [ ] After #20's prebuild: the iOS `Info.plist` has no `NSUserTrackingUsageDescription` → AC-18
- [ ] With a dev build: `maestro test e2e/consent.yaml` passes, then the full `e2e/` suite passes through the consent subflow → AC-15
- [ ] Through the PostHog MCP: "Blitz Deck health" exists in both projects with the AC-16 insights, and reads back the Expo Go events in the test project → AC-16
- [ ] In both projects: Discard client IP data is on; check whether events still carry a country → AC-17

## Acceptance-criteria coverage
- AC-1: card UI steps, `ConsentCard.test.tsx`, `homeRoute.test.tsx` · AC-2: answer steps, `analytics.test.ts`, `analyticsExtras.test.tsx` · AC-3: value sourcing card step, `analytics.test.ts` · AC-4: Settings steps, `privacyGroup.test.tsx` · AC-5: crash switch step, `crashSwitch.test.ts` · AC-6: lint and check commands, `analytics.test.ts` · AC-7: `analytics.test.ts` (setup) · AC-8: match steps, `runnerAnalytics.test.ts` · AC-9: tutorial step, `basics.test.ts`, `drills.test.ts` · AC-10: level step, `profileStore.test.ts` · AC-11: picker, screen and setting steps, `analyticsExtras.test.tsx` · AC-12: key and dev send value steps · AC-13: toggle steps, `analyticsQueue.test.ts` · AC-14: `pnpm test` · AC-15: Maestro command · AC-16: MCP command · AC-17: IP command · AC-18: grep and `Info.plist` commands · AC-19: the Expo Go run
