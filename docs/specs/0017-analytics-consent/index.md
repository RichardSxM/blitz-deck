# 0017. Analytics and consent: PostHog, opt in for everyone, crash reports with an off switch

**Date**: 2026-12-08
**Status**: In Progress

## Summary

Blitz Deck starts measuring how it is played (retention, match balance, twist usage, tutorial drop off) with PostHog, a product analytics service with a free tier of about a million events a month, hosted in the EU. Nothing is sent until the player says yes on a short card at first launch, and they can change their mind in a new Privacy group in Settings. Crash reports (Sentry, already in the app) stay on by default with an off switch beside it. There's no tracking across apps and no Apple tracking prompt. Those belong to ads (#18).

## Requirements

**User stories**:
- As a player, I want a clear, honest choice about sharing gameplay stats, and to change it any time, so I stay in control of my data.
- As a player, I want to turn crash reports off if I prefer, without losing anything in the game.
- As the publisher, I want to see whether players come back, whether characters and bots are fair, which twists get used and where the tutorial loses people, so I can tune the game.
- As the publisher, I want the store privacy forms (#19) to match exactly what the app collects.

**Acceptance criteria**:
- **AC-1**: Consent card. When `needsConsent()` is true (AC-3), Home presents the `/consent` route from its `useFocusEffect`, before anything else can be tapped: the callback checks `needsConsent()` again, checks a module level `consentPresented` flag (set before the push, so the focus that follows closing the card never pushes again in that app run), and sets `pressed.current = true` before `router.push('/consent')`, so Play, the picker, How to play and Settings can't open in the gap. A failed push clears both and reports with `reportError(error, { area: 'home', action: 'consent' })`. `src/app/consent.tsx` is a thin route that renders `ConsentCard` from `src/ui/privacy/`. `_layout.tsx` registers it as a full screen modal with `gestureEnabled: false` and `animation: 'fade'` (like `/match`), and `ConsentCard` consumes Android hardware back with a `BackHandler` listener that returns `true`, so only the two buttons close it. A cold deep link straight to `/match` never mounts Home, so no card shows until the player reaches Home; that is accepted, because nothing is sent before a yes. Content, top to bottom: the title "Help make Blitz Deck better?" (header role); the body "Share anonymous gameplay stats, like matches, tutorial steps and settings. No name, no account, no ad tracking. You can change this any time in Settings."; the line "Crash reports are on to help fix bugs. You can turn them off in Settings."; a "Privacy policy" link (testID `consent-privacy`, role `link`, through `openLegalPage('privacy')`) shown only when `isLegalUrl(LEGAL_URLS.privacy)`; then two buttons with the same variant, size and weight: "Sure" (testID `consent-yes`) and "No thanks" (testID `consent-no`), both role `button`. Built to `docs/DESIGN.md`, with no system styled controls. The menu music keeps playing (`useMusicScene('menu')`). A tap plays `tap`. The buttons share one guard, so a tap burst answers once.
- **AC-2**: Answer. "Sure" sets the privacy record to `analytics: 'granted'`, `consentVersion: CONSENT_VERSION`, `answeredAt: Date.now()`, then calls `setAnalyticsConsent(true)` and closes the card. "No thanks" sets `analytics: 'denied'` with the same two fields and calls `setAnalyticsConsent(false)`. No event of any kind is sent before a "Sure". A yes (from the card or the Settings toggle) then sends one `analytics_enabled` event, which is the retention starting point, because the SDK was opted out at launch and so never captured that session's `Application Installed` or `Application Opened`. "No thanks" sends nothing.
- **AC-3**: Re-ask rule. `CONSENT_VERSION = 1` lives in `src/services/analytics.ts`. `needsConsent()` is true when `analytics === 'unanswered'`, or when `analytics === 'granted'` and `consentVersion < CONSENT_VERSION`. A `denied` answer is never asked again, so nobody gets nagged. `isAnalyticsAllowed()` is true only when `analytics === 'granted'` and `consentVersion === CONSENT_VERSION`, so a yes to an older version sends nothing until it's answered again.
- **AC-4**: Settings Privacy group. A new **Privacy** group sits between Help and About in `SettingsScreen`, with the same group label style. Its rows: "Share gameplay stats" (`Toggle`, testID `setting-analytics`), on when `isAnalyticsAllowed()`; "Send crash reports" (`Toggle`, testID `setting-crash-reports`), bound to `crashReports`; and, only while analytics is allowed, an "Analytics ID" row (testID `setting-analytics-id`) that shows `analyticsId()` as selectable text (`<Text selectable>`, no clipboard module), with the hint "Quote this ID to have your stats deleted." Turning the analytics toggle on counts as consent and writes the same three fields as "Sure". Turning it off writes the same as "No thanks". Toggles play `tap` like the Sound group.
- **AC-5**: Crash report switch. `crashReports` defaults to `true`. `initSentry()` also requires `crashReports`, so with it off at launch, Sentry is never started. While running, the switch works through a gate, not by closing and starting Sentry again (starting again after `close()` is unproven on React Native): `Sentry.init` gets a `beforeSend` that returns `null` (drops the event) whenever `crashReports` is false at that moment. Turning it off therefore stops sending at once. Turning it on sends again at once, and if Sentry was never started this launch (it was off at launch), `setCrashReportsEnabled(true)` calls `initSentry()`, which still respects `dsn` and `sentryEnabled`. `sentry.ts` reads the record with a lazy `require('@/stores/privacyStore')` inside the function, never a top level import, because `privacyStore` imports `persist.ts`, which imports `sentry.ts` (an import cycle). Reading it in `initSentry()` at module load is safe only because `kvStorage` (MMKV, or memory) is synchronous, so the store has loaded its saved value by then. The existing helpers (`reportError`, `reportMatchError`, `addBreadcrumb`, `captureWarning`) stay safe to call with Sentry off (no throw, nothing sent). Nothing is sent about the switch itself.
- **AC-6**: Analytics service. `src/services/analytics.ts` is the only module that imports `posthog-react-native`. An ESLint `no-restricted-imports` rule in `eslint.config.js` enforces this everywhere else. It exports `initAnalytics()`, `track(event: AnalyticsEvent)`, `screen(name: ScreenName)`, `setAnalyticsConsent(granted: boolean): Promise<void>`, `analyticsId(): string | null`, `needsConsent()`, `isAnalyticsAllowed()` and `CONSENT_VERSION`. `AnalyticsEvent` is a discriminated union in `src/services/analyticsEvents.ts`, one member per catalogue event, so a wrong name or property fails the typecheck. `track` and `screen` do nothing unless `isAnalyticsAllowed()` and a key is configured. No export ever throws. The first failure of an SDK call (tracked by a module level `reported` flag) reports once a session with `reportError(error, { area: 'analytics', action })`, and analytics stays off for the rest of that session. In a dev build without the test flag (AC-12), each call logs `[analytics] <name> <props>` to the console and sends nothing.
- **AC-7**: PostHog setup. `initAnalytics()` runs once in `_layout.tsx` after `initSentry()`. It creates the client with the key from `extra.posthogKey`, `host: 'https://eu.i.posthog.com'`, `defaultOptIn: false`, `captureAppLifecycleEvents: true`, autocapture fully off (`captureTouches: false`, `captureScreens: false`), session replay off (`enableSessionReplay: false`), and `customStorage` backed by `kvStorage` (MMKV, or memory in Expo Go): `kvStorage` is synchronous and returns `string | null`, which matches PostHog's `getItem` and `setItem`, and the adapter also passes `removeItem`. PostHog saves its own opt out flag, so the record is the single source of truth: at init the service calls `optIn()` when `isAnalyticsAllowed()` and `optOut()` otherwise, every launch. It registers `engine_version` (from `src/engine/version.ts`) as a property sent with every event. It never calls `identify`, `alias` or person property setters. If the SDK version offers a person profiles option, it is set so anonymous events create no person profiles.
- **AC-8**: Match events. The runner gets an optional `deps.track` beside `deps.breadcrumb`, wired in `useMatchRunner` to `track`. `useTutorial` builds its own runner and never passes it, and the runner also skips both events when `setup.drill !== undefined` (the same guard `awardOnce` uses). Each session keeps a `startedSent` flag and an `endedSent` flag. `match_started` is sent once, in `newSession` at the point where the deal's events are first published, with `mode`, `seats`, `difficulty`, `character` (your seat's resolved id) and `seed` (a number; it identifies a deal, not a person), and sets `startedSent`. `match_ended` is sent at most once, and only when `startedSent` is set:
  - At `matchOver`: `result` `win` (your placing is 1) or `loss`, `placing`, `reason` (`out`, `matchCap` or `turnCap`), `duration_ms` = `matchOver.at` (engine time starts at 0 at create and counts active time), and `matchOver.stats[HUMAN_SEAT]`.
  - From the runner's `restart()` while the session is live (status not `over` and not `error`): `result: 'quit'`, `reason: 'restart'`. A Rematch after `over` sends nothing, since `endedSent` is already set.
  - From the runner's `dispose()` while the session is live: `result: 'quit'`, `reason: 'quit'`. This covers Quit in the pause overlay, Android back and any other way the screen unmounts, with no UI change. A dispose caused by the `useMatchRunner` effect's setup changing counts as a quit too.
  - On both quit paths, `duration_ms` is the runner's active time helper (the clock now minus the origin and the total paused time, so pause time is left out), and the stats are the live `s.state.seats[HUMAN_SEAT].stats`.
  - Stats map from camelCase to snake_case one to one: `cardsPlayed` → `cards_played`, `chains`, `longestChain` → `longest_chain`, `slams`, `stacksPassed` → `stacks_passed`, `bombBlasts` → `bomb_blasts`, `blitzMisses` → `blitz_misses`, `timeouts`, `powersFired` → `powers_fired`.
  - Both events carry the `match_started` setup properties. A match lost to an app kill sends no `match_ended`. A quit during dealing, before the deal publishes, sends neither event.
- **AC-9**: Tutorial events. `createDirector` (`src/match/tutorial/director.ts`) gets an optional `track` dependency beside its `breadcrumb`, wired by `useTutorial` to `track`. At each of the five spec 0013 AC-18 breadcrumb call sites, the director calls `track` with the matching event, never by matching breadcrumb text (drill start, drill finish, scene retry, skip, leave, in that order): `tutorial_drill_started`, `tutorial_drill_finished`, `tutorial_scene_retried`, `tutorial_skipped`, `tutorial_left`, each with `drill`, `scene` and `mode` (`first` or `replay`).
- **AC-10**: Progression events. At the profile award point (beside `crumb` in `profileStore`): `level_up` with `level_before` and `level_after` when `levelAfter > levelBefore` (one event, even for several levels at once), and one `unlock_earned` per id in `unlocked`, with `unlock` (the `UnlockId`) and `source` (`match` or `tutorial`).
- **AC-11**: Extra events. `setting_changed` when Sound effects, Music or Haptics is toggled (`setting`: `sound`, `music` or `haptics`; `value`: boolean). The privacy toggles never send one. `character_picker_opened` from the mount effect of the `/characters` route (`src/app/characters.tsx`). `character_picked` with `character` at the pick call site in `CharacterPicker` (where `setCharacter(id)` is followed by `onDone()`). `screen(name)` for five screens, sent from the root layout when `usePathname()` or the `replay` param (`useGlobalSearchParams`) changes: `/` → `home`, `/profile` → `profile`, `/settings` → `settings`, `/characters` → `characters`, and `/tutorial` with `replay === '1'` → `how_to_play` (the drill list). Dev only routes, `/match`, `/consent` and the first run `/tutorial` send none. The first `home` screen event goes out on the return from `/consent` after a yes (the path changes from `/consent` back to `/`).
- **AC-12**: Keys per build. `app.config.ts` adds `posthogKey` per variant in `VARIANTS` (public project keys, like the DSNs): `production` gets the production project key, `preview` gets the test project key, and `development` (including the e2e build) gets `null`. `extra.posthogKey` takes `process.env.EXPO_PUBLIC_POSTHOG_KEY` first, like the DSN. A new script `"start:go:analytics": "EXPO_PUBLIC_POSTHOG_KEY=<test key> EXPO_PUBLIC_ANALYTICS_SEND=1 expo start --go"` lets an Expo Go session send to the test project. With `EXPO_PUBLIC_ANALYTICS_SEND=1`, dev builds send instead of only logging. With no key, analytics stays silently off.
- **AC-13**: Opting out. `setAnalyticsConsent(false)` calls the SDK's `optOut()`, then `reset()`, so the install ID is replaced. Queued, unsent events must be dropped too: the build checks the installed SDK source, and if `optOut()` and `reset()` leave the persisted queue in place, the service deletes PostHog's queue keys through the `customStorage` adapter. A unit test proves that no event captured before the opt out is sent after it. A later yes starts with a fresh, unlinked ID. Calls are serialized (each waits for the previous), so fast toggling ends in the last state chosen.
- **AC-14**: Failure and performance. Offline events stay queued in storage and are sent on a later flush. A storage fault falls back to memory (the `kvStorage` behaviour) and never reaches the UI. No analytics call runs in a worklet or per frame. `match_ended` is sent from the result path, never inside an animation callback. The bot arena suites and `pnpm check` still pass.
- **AC-15**: Maestro. A new `e2e/subflows/consent.yaml` first waits briefly for the card (`extendedWaitUntil` with `visible: { id: consent-no }`, a 5 second timeout, `optional: true`), because the card is pushed just after Home's first focus, then taps `consent-no` only when it is visible (`runFlow` with `when: visible`). Every existing flow in `e2e/` runs it right after `launchApp` and before `skip-tutorial.yaml` or any other step. Flows that start with `openLink` to `/match` never see the card, and the optional wait and the `when` guard let them pass. A new `e2e/consent.yaml` checks both paths on a fresh install: "No thanks" leaves the analytics toggle off with no ID row; then turning the toggle on shows the ID row, and turning it off hides it again; and on a second fresh install, "Sure" shows the toggle on and the ID row.
- **AC-16**: Dashboard. Through the PostHog MCP, the build creates one dashboard named "Blitz Deck health", in both the test and the production project, with these insights: retention starting from `analytics_enabled` and returning on `Application Opened` (day 1, 7, 30); daily active installs and average session length; `match_ended` win rate broken down by `character` and by `difficulty`; quit rate (`result = quit`) by `difficulty`; average `duration_ms`; average `chains`, `slams`, `powers_fired`, `bomb_blasts` and `timeouts` per match by `mode`; the first run tutorial funnel (`tutorial_drill_started` for drill 1 through `tutorial_drill_finished` for the last drill, `mode = first`); and the `level_up` distribution of `level_after`. `/check verify` reads it back from the test project after sending events from Expo Go.
- **AC-17**: PostHog project privacy. Both projects are set to discard client IP data. The country stays only if PostHog still resolves it with the IP discarded. If it doesn't, privacy wins and there's no location at all. Data retention stays at the free plan default. The spec's data inventory (Feature design) is the source for #19's App Store privacy label and Play data safety form.
- **AC-18**: No tracking. The app adds no `expo-tracking-transparency`, no `NSUserTrackingUsageDescription`, no advertising ID access and no ATT prompt. A check confirms that none of these appear in `package.json`, `app.config.ts` or the prebuilt `Info.plist`. The UMP form and the ATT prompt move to #18 (ads), which raises `CONSENT_VERSION` if its purposes need a new yes.
- **AC-19**: Expo Go proof (the device check possible with no new Mac). On the iPhone with `pnpm start:go:analytics`, a fresh start shows the card. After "Sure" and one Classic match, backgrounding the app delivers `analytics_enabled`, `$screen` `home`, `match_started` and `match_ended` to the test project within a minute (`Application Opened` shows up from the next foreground) (seen through the PostHog MCP or the dashboard). After turning the toggle off and playing another match, nothing new arrives.

## Decision

**Chosen option**: Option 1: PostHog, opted out until the player says yes (see `rationale.md`).

PostHog Cloud EU through `posthog-react-native`, wrapped in one service, off until a versioned yes on a first launch card. Sentry stays on by default with a Settings off switch, and there is no cross app tracking.

**Implementation skills**: `posthog-instrumentation` (`posthog/posthog-for-claude`, `.agents/skills/posthog-instrumentation/`; generic and web oriented, and it shows `identify` with an email: this spec wins wherever they differ, and `identify` is never called) · `sentry-sdk-setup` (`getsentry/sentry-for-ai`, `.agents/skills/sentry-sdk-setup/`) · `react-native-mmkv` (`margelo/react-native-skills`, `.agents/skills/react-native-mmkv/`) · `zustand-persist-state` (`bkjain655/agent-skills`, `.agents/skills/zustand-persist-state/`) · `maestro-mobile-testing` (`tovimx/maestro-mobile-testing-skill`, `.agents/skills/maestro-mobile-testing/`) · `expo-router` (`expo/skills`, `.agents/skills/expo-router/`)

**MCP**: PostHog MCP (official, `https://mcp.posthog.com/mcp`; documented setup `npx @posthog/wizard mcp add`, which signs in through PostHog). You connect it once the PostHog account exists; AC-16 and AC-19 use it.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch** (no database; one new persisted store, plus PostHog's own anonymous ID):

`privacyStore` (`src/stores/privacyStore.ts`, Zustand `persist` through `kvStorage`, name `privacy`, `version: 1`; sanitizes field by field in both `migrate` and `merge`, like the other stores):

| Field | Type | Default | Rule |
|---|---|---|---|
| `analytics` | `'unanswered' \| 'granted' \| 'denied'` | `'unanswered'` | Any other stored value sanitizes to `'unanswered'` |
| `consentVersion` | `number \| null` | `null` | A positive integer, else `null`. `null` whenever `analytics` is `'unanswered'` |
| `answeredAt` | `number \| null` (epoch ms) | `null` | A finite positive number, else `null`. Set on every answer (card or toggle) |
| `crashReports` | `boolean` | `true` | A non boolean sanitizes to `true` |

Actions: `answerAnalytics(granted: boolean, version: number, at: number)`, `setCrashReports(on: boolean)`. The store holds no install ID. PostHog keeps its own random anonymous ID in `customStorage`, `analyticsId()` reads it, and `reset()` replaces it.

**State transitions** (`analytics`): `unanswered` → `granted` ("Sure" or toggle on) · `unanswered` → `denied` ("No thanks") · `granted` ↔ `denied` (Settings toggle) · `granted` at an older `consentVersion` → card again → `granted` or `denied` at the current version. Every transition into `denied` runs `optOut()` and `reset()`.

**Event catalogue** (`src/services/analyticsEvents.ts`; snake_case; no personal data, no free text):

| Event | Sent from | Properties |
|---|---|---|
| `Application Opened`, `Application Backgrounded`, `Application Installed`, `Application Updated` | PostHog lifecycle capture | SDK defaults |
| `analytics_enabled` | service, right after a yes (card or toggle) | none; the retention starting point |
| `$screen` | root layout, pathname or `replay` change | `$screen_name`: `home`, `profile`, `settings`, `how_to_play`, `characters` |
| `match_started` | runner, deal published | `mode`, `seats`, `difficulty`, `character`, `seed` |
| `match_ended` | runner: `matchOver`, live `restart()`, live `dispose()` | the `match_started` properties plus `result`, `placing`, `reason`, `duration_ms`, the nine snake_case `SeatStats` fields |
| `tutorial_drill_started`, `tutorial_drill_finished`, `tutorial_scene_retried`, `tutorial_skipped`, `tutorial_left` | `createDirector`'s `track` dep, at the AC-18 points | `drill`, `scene`, `mode` |
| `level_up` | profile award point | `level_before`, `level_after` |
| `unlock_earned` | profile award point | `unlock`, `source` |
| `setting_changed` | Sound group toggles | `setting`, `value` |
| `character_picker_opened`, `character_picked` | `/characters` mount; the `CharacterPicker` pick call | `character` (picked only) |

Every event also carries `engine_version` (registered). The SDK adds the app version and build, OS, device model and locale.

**Data inventory** (for #19's privacy label and data safety form):

| Data | Service | Linked to identity? | Used to track across apps? | Purpose | When |
|---|---|---|---|---|---|
| Gameplay events (catalogue above) | PostHog EU | No (random install ID only) | No | Analytics | Only after a yes |
| Device model, OS, app version, locale | PostHog EU | No | No | Analytics | Only after a yes |
| Coarse location (country, if kept per AC-17) | PostHog EU | No | No | Analytics | Only after a yes |
| Crash and error reports, breadcrumbs, match move lists | Sentry (EU ingest) | No (`sendDefaultPii: false`) | No | App functionality (diagnostics) | On by default, off switch |

**Interface surface**:

| Function / route | Kind | Inputs | Output / effect | Errors |
|---|---|---|---|---|
| `initAnalytics()` | service | none | client created; opted in if allowed | SDK throws: `reportError` once, analytics off this session |
| `track(event)` | service | `AnalyticsEvent` | captured if allowed and keyed; dev logs | swallowed; first failure reported once |
| `screen(name)` | service | `ScreenName` | `$screen` if allowed | as `track` |
| `setAnalyticsConsent(granted)` | service | `boolean` | `optIn()`, or `optOut()` then `reset()`; serialized | swallowed; reported once |
| `analyticsId()` | service | none | the SDK's distinct ID, or `null` when off or failed | never throws |
| `needsConsent()`, `isAnalyticsAllowed()` | service | none | per AC-3 | none |
| `initSentry()` | service (changed) | none | starts only when `crashReports` is on; adds the `beforeSend` gate | unchanged |
| `setCrashReportsEnabled(on)` | service (new, `sentry.ts`) | `boolean` | writes the record (the gate follows it); `on` and not started this launch: `initSentry()` | swallowed, never throws |
| runner `restart()`, `dispose()` | match (changed) | none | also send the quit `match_ended` when the session is live (AC-8) | none |
| director `track` dep | tutorial (new) | `AnalyticsEvent` | forwards to `track` | none (optional dep) |
| `/consent` | route | none | `ConsentCard` (AC-1) | none |
| runner `deps.track` | match dep | `AnalyticsEvent` | forwards to `track` | none (optional dep) |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Card shows | whether to show | `needsConsent()` over `privacyStore` and `CONSENT_VERSION` |
| Card | Privacy link visibility, URL | `LEGAL_URLS.privacy` and `isLegalUrl` (spec 0014, set by #19) |
| Answer | `consentVersion` | `CONSENT_VERSION` constant in `src/services/analytics.ts` |
| Answer | `answeredAt` | `Date.now()` at the tap (stores may read the clock; the engine may not) |
| PostHog init | project key | `extra.posthogKey`: `EXPO_PUBLIC_POSTHOG_KEY` env, else `VARIANTS[variant].posthogKey` in `app.config.ts`; the two real keys come from you after creating the projects (build plan task 6) |
| PostHog init | host | constant `https://eu.i.posthog.com` |
| Dev send | whether a dev build sends | `EXPO_PUBLIC_ANALYTICS_SEND === '1'` |
| All events | `engine_version` | `ENGINE_VERSION` from `src/engine/version.ts` |
| `match_started` | `mode`, `seats`, `difficulty`, `seed` | the runner's `setup` and seed |
| `match_started` | `character` | your seat's resolved `characterId` in engine state (`random` resolved at create) |
| `match_ended` | `result`, `placing` | your entry in `matchOver.result`, or `'quit'` and `null` on a live `restart()` or `dispose()` |
| `match_ended` | `reason` | `matchOver.reason`, or `'restart'` from a live `restart()`, or `'quit'` from a live `dispose()` |
| `match_ended` | `duration_ms` | `matchOver.at` (engine time is active time from 0), or the runner's active time helper on a quit |
| `match_ended` | stats | `matchOver.stats[HUMAN_SEAT]`, or the live `s.state.seats[HUMAN_SEAT].stats` on a quit, mapped per AC-8 |
| Match events | whether to send | the session's `startedSent` and `endedSent` flags, the status, and `setup.drill === undefined` |
| Tutorial events | `drill`, `scene`, `mode` | the same data the director passes to its AC-18 breadcrumbs |
| `level_up`, `unlock_earned` | levels, unlock ids, `source` | `AwardResult` (`levelBefore`, `levelAfter`, `unlocked`) and the award `kind` |
| `setting_changed` | `setting`, `value` | the toggled `settingsStore` field and its new value |
| `character_picked` | `character` | the picker's confirmed `CharacterPick` |
| `$screen` | name | `usePathname()` plus the `replay` param from `useGlobalSearchParams()`, mapped by the fixed table in AC-11; unmapped paths send nothing |
| Card push | whether to push now | `needsConsent()`, the module level `consentPresented` flag, and Home's `pressed` guard |
| Analytics ID row | the ID | `analyticsId()` (the SDK's distinct ID) |
| Crash toggle | state | `privacyStore.crashReports` |

**Key invariants**:
- Nothing reaches PostHog unless `isAnalyticsAllowed()` and a key exists. Opt out is the SDK default (`defaultOptIn: false`), so a bug in the gate still sends nothing.
- `posthog-react-native` is imported only in `src/services/analytics.ts` (lint enforced). `src/engine/` and `src/bots/` stay untouched. `render/` and `ui/` call only the service.
- No event carries a name, free text, the analytics ID as a property, or anything typed by the player.
- `match_started` and `match_ended` are sent at most once per match, and never for tutorial matches.
- A `denied` answer is never asked again. A `granted` answer from an older `CONSENT_VERSION` sends nothing until it's answered again.
- No analytics or privacy failure ever throws to the UI.

**Security model**: There are no accounts or roles. Both PostHog project keys are write only public keys (like Sentry DSNs), safe in `app.config.ts`. The PostHog personal API key, if one is ever made, never enters the repo or the app. Deletion runs by hand: the player quotes their analytics ID (AC-4) by email per the privacy policy (#19), and you delete that person in the PostHog dashboard. Compliance scope: GDPR and ePrivacy (the install ID is personal data, so consent comes first), UK GDPR, and the App Store and Play privacy disclosures. The audience is 13 and up (your call), so COPPA and the Kids category don't apply. The consent record (`answeredAt`, `consentVersion`) is the local proof of consent. There is no server side audit log, which is acceptable here because no data is sent without it.

**Configuration required**:
- `VARIANTS[*].posthogKey` in `app.config.ts`: the production and test PostHog project keys (public; set after task 6).
- `EXPO_PUBLIC_POSTHOG_KEY`: optional override, like `EXPO_PUBLIC_SENTRY_DSN`.
- `EXPO_PUBLIC_ANALYTICS_SEND`: `1` lets a dev or Expo Go session send instead of only logging.
- New packages, through `npx expo install`: `posthog-react-native` plus its Expo peers `expo-file-system`, `expo-device`, `expo-localization` (`expo-application` is already present). These are native modules, so the fingerprint changes and the next dev build (spec 0016) includes them. Expo Go already ships them.
- Prerequisite (you, free, no card): two PostHog Cloud **EU** organizations, because the free plan allows one project per organization. Both exist since 2026-12-08, and both projects discard client IP data (AC-17):

  | Organization | Project (id) | Project key (public, like a DSN) | Used by |
  |---|---|---|---|
  | Blitz Deck | Blitz Deck (389132) | `phc_mLtDd5YmPyfL4p75e2DiomnXhDm6sjSgTRc9TeY4BP7S` | `production` variant |
  | Blitz Deck(test) | Blitz Deck (test) (389317) | `phc_tkxZKCdCPSn2onAibqD9mkDseogZHUvU2xnpms3vapnT` | `preview` variant, `start:go:analytics` |
 Everywhere this spec says "the test project", it means the project in the test organization.

**Critical test scenarios**:
- Happy path: fresh install, "Sure", one match, background: lifecycle, `$screen` and both match events arrive in the test project; verifies **AC-1**, **AC-2**, **AC-8**, **AC-19**.
- Consent gate: with `analytics` `unanswered` or `denied`, a full match calls the SDK capture zero times (mocked SDK); verifies **AC-2**, **AC-6**.
- Re-ask: a stored `granted` at version 0 shows the card and sends nothing until it's answered; a stored `denied` at version 0 shows no card; verifies **AC-3**.
- Withdrawal: toggle off calls `optOut` then `reset`, the ID row disappears, and a later yes gives a different ID; fast toggling ends in the last state; verifies **AC-4**, **AC-13**.
- Crash switch: with it off, `beforeSend` returns `null`; turning it on again lets the next event through with no second `Sentry.init`; a launch with it off never calls `Sentry.init`, and turning it on then calls it once; `reportError` with it off doesn't throw; importing `sentry.ts` creates no import cycle; verifies **AC-5**.
- Quit: `dispose()` mid match sends one `match_ended` with `result: 'quit'`, the live stats and an active time that leaves pauses out; a live `restart()` sends `reason: 'restart'`; a Rematch after `over` sends nothing; a dispose during dealing sends neither event; a tutorial match sends neither event; verifies **AC-8**.
- First run screen: "Sure" on the card, then the return to `/` sends `analytics_enabled` then `$screen` `home`; `/tutorial` sends `how_to_play` only with `replay=1`; verifies **AC-2**, **AC-11**.
- Home guard: the focus after the card closes doesn't push `/consent` again, and a Play tap while the push is pending does nothing; verifies **AC-1**.
- Faults: `posthog-react-native` throwing at init or capture reports once and never throws; an MMKV fault keeps the app running; verifies **AC-6**, **AC-14**.
- Corrupt record: garbage in the persisted `privacy` record sanitizes to the defaults (and so shows the card); verifies **AC-3** and the data model.
- Lint: importing `posthog-react-native` from `src/ui/` fails `pnpm lint`; verifies **AC-6**.
- Maestro: `e2e/consent.yaml` passes both paths, and every other flow still passes through the subflow; verifies **AC-15** (needs a dev build, spec 0016).

## Build plan

Skateboard: the first slice is a usable whole (players get a real, honest choice that the app already honours, and crash reports obey it), before any event goes anywhere. Each later slice adds one dashboard question.

1. **Privacy record.** `src/stores/privacyStore.ts` per the data model, with sanitizing `migrate` and `merge` and unit tests (defaults, corrupt values, transitions); satisfies **AC-2**, **AC-3**.
2. **Analytics service with no destination yet.** `npx expo install posthog-react-native expo-file-system expo-device expo-localization`. Write `src/services/analyticsEvents.ts` (the typed catalogue) and `src/services/analytics.ts` (AC-6, AC-7, AC-13, with the `kvStorage` adapter, the gate, the serialized consent calls, report once, and the dev console log). Call `initAnalytics()` in `_layout.tsx`. Add the ESLint `no-restricted-imports` rule. Tests use a mocked SDK; satisfies **AC-6**, **AC-7**, **AC-13**, **AC-14**.
3. **Crash report switch.** Gate `initSentry()` on `crashReports` (read through a lazy `require`), add the `beforeSend` gate and `setCrashReportsEnabled`, with tests; satisfies **AC-5**.
4. **Consent card and Privacy group.** The `/consent` route and `ConsentCard` (AC-1), presented from Home's first focus. The Privacy group in `SettingsScreen` (AC-4). Component tests for both, including the tap burst guard and the hidden privacy link; satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**.
5. **Keep Maestro green.** `e2e/subflows/consent.yaml`, the `runFlow` line in every existing flow, `e2e/consent.yaml`, and `maestro check-syntax` on all of them. Running them waits for spec 0016's dev build; satisfies **AC-15**.
6. **PostHog account (you).** Create the two EU organizations (production and test, one project each), turn on discard client IP data in both projects (all done on 2026-12-08; the keys are in the Configuration table above), and paste the two project keys into `VARIANTS` in `app.config.ts`. Add `start:go:analytics` with the test key. Connect the PostHog MCP; satisfies **AC-12**, **AC-17**.
7. **First real data: matches.** `deps.track` in the runner and `useMatchRunner`, the `startedSent` and `endedSent` flags, `match_started` at the deal publish point, and `match_ended` from `matchOver`, a live `restart()` and a live `dispose()` (no UI change), with runner tests: once per match, quit stats and active time, Rematch silent, quit during dealing silent, tutorial excluded. Then run the AC-19 Expo Go check; satisfies **AC-8**, **AC-14**, **AC-19**.
8. **Funnels: tutorial and progression.** The director's `track` dep with events at its five AC-18 call sites, and events at the profile award point, with tests; satisfies **AC-9**, **AC-10**.
9. **Extras.** `setting_changed`, the two picker events at their named call sites, and the root layout `$screen` mapping (pathname plus `replay`), with tests; satisfies **AC-11**.
10. **Dashboard, privacy check, no tracking check.** Create "Blitz Deck health" in both projects through the MCP (`switch-organization` between them) and read it back with Expo Go data in the test project. Confirm whether the country survives the IP discard (AC-17). Run the no tracking check (AC-18): grep `package.json` and `app.config.ts` now, and the prebuilt `Info.plist` once spec 0016 builds; satisfies **AC-16**, **AC-17**, **AC-18**.

## Consequences

**Positive**:
- All four questions (retention, balance, twist usage, tutorial drop off) are answered by built in PostHog views, with no export work, inside the free tier: about 10 to 20 events a session leaves room for tens of thousands of monthly players.
- Consent is legal in every region with no country detection, and the store privacy label stays light (no tracking, nothing linked to identity).
- Most of it is checkable now, with no new Mac: PostHog and its Expo peers run in Expo Go (AC-19). Only Maestro and the `Info.plist` check wait for spec 0016.
- The typed catalogue plus the lint rule keep event names stable and the SDK contained.
- `CONSENT_VERSION` gives #18 a clean way to ask again when ads change the purposes.

**Negative / tradeoffs**:
- You only see players who say yes, often half or fewer, so the numbers are a sample that leans toward engaged players. Read them as trends, not totals.
- Another vendor and account to keep, split across two free organizations, because the free plan allows one project per organization (each has its own allowance, so test events don't eat into production's million).
- Four new packages (`posthog-react-native` plus three native Expo peers) change the fingerprint, so the next dev build is required before the dev client runs this code (spec 0016 waits for a Mac anyway).
- The SDK is opted out at launch, so PostHog's own `Application Installed` and the first `Application Opened` are never captured for a new player. Retention therefore starts from `analytics_enabled`, and the dashboard must use it as the first event.
- In Expo Go the PostHog ID resets with each reload (memory storage), so retention can't be tested there; only on a dev build.
- Deletion requests are manual, by email and the dashboard.
- In Expo Go, `kvStorage` is memory, so the card shows again after each reload there. That's expected, not a bug.
- Crash reports from players who turned them off are lost, including ones you would want.

**Neutral**:
- Spec 0001 assigned UMP and ATT gating to #17. They move to #18, since only ads need them. This spec gates analytics and Sentry only.
- Every Maestro flow gains one `runFlow` line.
- Settings gains a fourth group, so the sheet scrolls sooner on small phones (it already scrolls, per spec 0014 AC-2).

## Follow-up

- [ ] `/sync`: add `posthog-instrumentation` (`posthog/posthog-for-claude`, generic, the spec wins) to `AGENTS.md` `## Agent skills`, and PostHog MCP to the `MCP servers:` line once connected. Record under `Declined:` that `posthog/skills` (`integration-react-native`, `feature-flags-react-native`) and `posthog/ai-plugin` (`instrument-product-analytics`) were picked but failed to install on 2026-12-08 (the registry points at missing files); retry them later rather than offering them as new.
- [ ] `/sync`: add a rule to `AGENTS.md`: analytics only through `src/services/analytics.ts` and the typed catalogue; a new event means a spec update.
- [ ] Spec 0001: its Quality row and Follow-up "#17 Analytics & consent" are settled here; the UMP and ATT part moves to #18.
- [ ] #18 Ads: owns the UMP form, the ATT prompt and any advertising ID use; raise `CONSENT_VERSION` if the yes must cover new purposes; add an ads row to the data inventory.
- [ ] #19 Store listing and legal: build the privacy label and data safety form from the data inventory; the privacy policy names PostHog (EU) and Sentry, explains the analytics ID and gives the deletion email. Setting `LEGAL_URLS.privacy` also lights up the card's link.
- [ ] Specs 0013 and 0015: tick their "#17 Analytics" follow ups when task 8 lands.
- [ ] Spec 0016: once a dev build exists, run `e2e/consent.yaml` and the full suite, plus the `Info.plist` part of AC-18.
- [ ] Later, optional: PostHog feature flags could tune the shot clock pacing (spec 0010's 6 s and 3 s) without a release. That would be its own decision.
