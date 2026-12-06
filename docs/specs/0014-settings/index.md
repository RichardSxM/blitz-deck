# 0014. Settings: a gear on Home opens a sheet of neon toggles, legal rows wait for #19, and your match setup is remembered

**Date**: 2026-12-06
**Status**: In Progress

## Summary

A gear button in the top right of Home opens Settings as a sheet, like the character picker. The sheet holds three neon toggles (sound, music, haptics) that work at once, a How to play row, a Privacy and a Terms row, and a small version line. The Privacy and Terms rows stay hidden until #19 publishes the real pages, then open them in an in app browser (a browser panel over the game). Home also starts remembering your last Mode, Rivals, Difficulty and Character across restarts.

## Requirements

**User stories**:
- As a player, I want to turn sound, music or haptics off from one obvious place, so the game fits where I am playing.
- As a player, I want to replay a lesson from Settings, so I can learn a twist again without hunting for it.
- As a player, I want the app to open with the setup I last used, so I do not tap Hard every session.
- As the publisher, I want the privacy policy and terms one tap away inside the app once they exist, so the stores accept the build.

**Acceptance criteria**:
- **AC-1**: Home entry. Home shows a gear icon button (Phosphor `GearSix`, color `color.ui.inkDim`) in the top right corner over the hero, inside the safe area, on every variant (production included) and whatever the tutorial record says. testID `settings-button`, role `button`, accessibility label "Settings", hit area at least `size.hit.min` (44) square. It is present from the first frame (no intro animation) and never moves the hero, the chips or Play: it is positioned absolutely inside Home's existing `SafeAreaView`, offset `space[2]` from the top and right edges of that area (times `useScale()`), so it sits in the hero's empty top corner on every phone size. It shows before the tutorial is done too, so a first launch player may open Settings (and the drill list) before the first run; that is intended. A tap plays the `tap` press cue and pushes `/settings`. It shares Home's Play guard (`pressed` ref in `src/app/index.tsx`), so a tap burst opens one sheet and Play cannot fire while it opens; the guard reopens on focus as today.
- **AC-2**: Settings sheet. `src/app/settings.tsx` is a thin route rendering `SettingsScreen` from `src/ui/settings/`. `_layout.tsx` presents it as a form sheet with the character picker's options (`sheetAllowedDetents: [0.6, 1]`, grabber, `sheetCornerRadius: 24`, `animation: 'default'`). The route calls `useMusicScene('menu')`, so the menu loop carries on. Content, top to bottom: the title "Settings" (header role) with a close button (Phosphor `X`, testID `settings-close`, role `button`, label "Close") that calls `goHome()`; a **Sound** group (Sound effects, Music, Haptics); a **Help** group (How to play); an **About** group (Privacy policy, Terms of use, per AC-6); and the version line (AC-7). If the content is taller than the detent, it scrolls. Group labels use the section label style of `ChoiceChips`. Everything builds to `docs/DESIGN.md` with no system styled controls. The grabber and swipe down dismiss need no extra handling. **Shared close rule:** the "back when you can, else replace with `/`" rule is copied today in `src/app/match.tsx`, `src/app/tutorial.tsx`, `src/app/characters.tsx` and `src/ui/gallery/DesignGallery.tsx`; extract it once as `goHome()` in `src/ui/navigation.ts` and use it in all four plus Settings, with no change in behaviour.
- **AC-3**: Neon Toggle. A new design system component `src/ui/Toggle.tsx`: a row with the label on the left and a neon tube switch on the right; the whole row is the hit target (at least 44 tall). Props `{ label: string; value: boolean; onChange: (next: boolean) => void; testID: string }`. Role `switch`, `accessibilityState={{ checked: value }}`, accessibility label = `label`. Built from plain Views animated with Reanimated (no Skia). On, the tube and thumb light in `toggle.onColor` with glow (a new token, starting at `color.ui.surfaceEdge` and tuned in the gallery); off, the tube is `color.ui.inkDim` at `toggle.offOpacity` with no glow, and the thumb sits left, so the state never relies on color alone (position plus glow). The thumb slides on the UI thread with the `snappy` spring through the theme's `useMotion()`, which already swaps springs for `quick` timing under Reduce Motion. `Toggle` itself plays no sound; the caller decides the cue. Its sizes (`toggle.trackWidth`, `toggle.trackHeight`, `toggle.thumbSize`), `toggle.onColor` and `toggle.offOpacity` live as tokens in `src/ui/theme/tokens.ts` with the matching DESIGN.md entry in the same commit (the drift test keeps them in step), and the design gallery shows it on and off.
- **AC-4**: Audio toggles. "Sound effects" (testID `setting-sound`), "Music" (`setting-music`) and "Haptics" (`setting-haptics`) read and write `settingsStore` through `useSettings` (spec 0012 AC-1); no new storage. A change takes effect at once with the behaviour spec 0012 AC-1 already defines (SFX voices stop, music fades over `MUSIC_TOGGLE_FADE_MS`, haptics no op). After the setter runs, `SettingsScreen` (in each row's `onChange`, not inside `Toggle`) plays the `tap` press cue. `playPressCue('tap')` calls `playCue('ui.tap')` and `haptic('tick')`, and both services read `settingsStore.getState()` on each call, so turning Sound on is heard and turning it off is silent, and turning Haptics on gives a tick. The values survive an app restart on a dev or production build (MMKV); in Expo Go they reset on reload, as spec 0012 states.
- **AC-5**: How to play row. A row "How to play" (testID `setting-how-to-play`, role `button`) plays the `tap` cue and calls `router.replace({ pathname: '/tutorial', params: { replay: '1' } })`, so the sheet is swapped for the drill list and Home stays below it. The drill list's Done (spec 0013 AC-15, `goHome`) then lands on Home. A replay from Settings never writes the tutorial record. If `replace` animates badly on device, the fallback is `router.back()` followed by the push once the sheet's `transitionEnd` fires; the landing rule (Done goes to Home) stays the same.
- **AC-6**: Legal rows. `src/services/legal.ts` exports `LEGAL_URLS: { privacy: string | null; terms: string | null }`, both `null` until #19 sets them, and `openLegalPage(kind: 'privacy' | 'terms'): Promise<void>`. A row renders only when its URL, trimmed, starts with `https://` (`isLegalUrl(url)`, unit tested): "Privacy policy" (testID `setting-privacy`, role `link`) and "Terms of use" (`setting-terms`, role `link`). If both are null, the About group shows only the version line. A tap plays `tap` and calls `openLegalPage`, which opens the URL with `expo-web-browser` `openBrowserAsync` (an in app browser: Safari View Controller on iOS, Custom Tabs on Android). The rows share one guard so a tap burst opens one browser; it clears when `openLegalPage` settles (the browser was closed, or the fallback or error report finished), not on focus, since a sheet gets no focus event. If `openBrowserAsync` throws, it falls back to `Linking.openURL` (from `expo-linking`); if that throws too, it reports with `reportError(error, { area: 'settings', action: 'legal' })` and the row stays usable. Music keeps its current behaviour while the browser shows (no special ducking).
- **AC-7**: Version line. A caption at the bottom of the sheet (testID `settings-version`, `GameText` caption, `inkDim`, not interactive) reads `Blitz Deck <version> (build <build>)`. `<version>` comes from `Constants.expoConfig?.version` (`expo-constants`, today `1.0.0` from `app.config.ts`). `<build>` comes from `expo-application` `nativeBuildVersion` (EAS keeps the build number remotely, `appVersionSource: remote`, so it is not in the config). The `(build …)` part is left out when `nativeBuildVersion` is null or the app runs in Expo Go (`Constants.executionEnvironment === ExecutionEnvironment.StoreClient`), where it would show Expo Go's own build. With no version at all it reads `Blitz Deck`. The raw values come from `getAppInfo()` in `src/services/appInfo.ts`; `SettingsScreen` formats them with `appVersionLabel()`. Tests mock `@/services/appInfo`.
- **AC-8**: Remembered setup. `setupStore` gains Zustand `persist` under the MMKV key `setup.last` (version 1) through `src/stores/persist.ts`, saving `mode`, `rivals`, `difficulty` and `character` only (the setters are not saved). It writes on every change (every chip tap and every character pick), so a restart shows exactly what Home showed. MMKV is synchronous, so the store hydrates at creation and Home's first frame already shows the saved setup (no flash of defaults). A pure `sanitizeSetup(stored: unknown): SetupValues` (unit tested) runs from both `migrate` and `merge`, as `sanitizePrefs` does: each field that is not a valid value falls back to its own `initialSetupState` default, the others are kept (mode passes `isMatchMode`, rivals in `1 | 2 | 3`, difficulty in `easy | normal | hard`, character passes `isCharacterPick`; both guards come from `@/match/params`, which `setupStore` already imports). So a mode or character that a later release removes falls back alone. A first launch, Expo Go (memory storage) or a broken record gives today's defaults (Blitz, 3 rivals, Normal, Random); a record that fails to parse leaves the defaults too (zustand `persist` catches read errors during hydrate). A saved `random` stays `random` and is rolled only when Play starts a match, as today. **The tutorial's first match is remembered:** `startFirstMatch` in `src/app/tutorial.tsx` keeps writing Blitz, 2 rivals, Easy into the store (spec 0013 AC-12), so after a new player's first run Home reopens on that setup; this is intended (it is the last setup played, and gentler for a new player). **Tests:** a new `resetSetupForTests()` in `setupStore.ts` points `kvStorage` at a fresh memory store (`setKeyValueForTests`) and sets `initialSetupState`; it replaces `setState(initialSetupState)` in `src/ui/home/__tests__/HomeScreen.test.tsx`, `src/ui/home/__tests__/characters.test.tsx`, `src/ui/__tests__/homeRoute.test.tsx`, `src/ui/__tests__/tutorialRoute.test.tsx` and `src/stores/__tests__/setupStore.test.ts`. The restart test reimports the store with `jest.isolateModules`, the same pattern as `settingsStore.test.ts`.
- **AC-9**: Proof. Jest covers the Toggle (role, checked state, onChange), the sheet's rows and testIDs, each toggle writing `settingsStore`, the How to play replace, legal rows hidden when null and shown for an injected `https` URL, the browser fallback and error report, the version line with and without a build, `sanitizeSetup`, and a restart simulation for both stores (write, recreate the store over the same fake key value storage, read back). A Maestro flow `e2e/settings.yaml` (with the skip tutorial subflow) opens Settings from Home, flips each toggle and checks its checked state, opens How to play and checks Done lands on Home (`home-screen` visible, and Play works again, so the guard reopened), then opens Settings again and closes it, landing on Home. You check it on your iPhone in Expo Go. The across restart check on a real device (toggles and setup kept after killing the app) is owed with the next EAS dev build.

## Decision

**Chosen option**: Gear on Home opening a `/settings` form sheet; legal rows hidden until #19 sets their URLs, then opened in an in app browser; `setupStore` persisted on every change.

**Implementation skills**: `react-native-mmkv` (`margelo/react-native-skills`, `.agents/skills/react-native-mmkv/`) · `zustand-persist-state` (`bkjain655/agent-skills`, `.agents/skills/zustand-persist-state/`, store patterns only) · `expo-router` (`expo/skills`, `.agents/skills/expo-router/`, form sheet and `replace`) · `expo-animation` (`expo/skills`, `.agents/skills/expo-animation/`, the Toggle thumb and Reduce Motion) · `game-ui-ux` (`gamedev-skills/awesome-gamedev-agent-skills`, `.agents/skills/game-ui-ux/`, safe area corner placement and accessibility minimums)

**Decisions made in the design (pick, why, runner up):**
- Legal links: hidden until set. Nothing disabled or broken can reach a player; #19 fills one constant. Runner up: visible "Coming soon" rows.
- Opening: `expo-web-browser`. The player stays in the game, and it is in Expo Go. Runner up: `Linking.openURL`, kept as the fallback.
- Entry: `GearSix` in the top right of Home. The usual game spot, costs the setup no space. Runner up: a text link beside How to play.
- Presentation: form sheet, matching the character picker. Runner up: a full screen route (revisit when #16 or #18 add many rows).
- Toggle: a new neon component, since DESIGN.md bans system switches. Runner up: On and Off chips.
- Setup: all four fields, saved on every change. Runner up: save only on Play.
- Replay exit: Settings swaps itself for the drill list, Done lands on Home. Runner up: return to Settings.
- Legal URLs as a code constant in `src/services/legal.ts` rather than `app.config.ts` `extra`: one typed place, testable, and OTA (over the air) updatable either way. Runner up: `extra`.
- Version build number from `expo-application` (a new, small module included in Expo Go). The config holds no build number under remote versioning. Runner up: show the version only.
- No Settings entry in the match pause menu for now (you picked Home only). Runner up: a pause menu row.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch** (plain JSON, on device only):

| Record | MMKV key | Fields | Owner |
|---|---|---|---|
| `AudioPrefs` | `prefs.audio` (exists, spec 0012) | `soundOn`, `musicOn`, `hapticsOn`: boolean, all `true` by default | `settingsStore` |
| `SetupValues` | `setup.last` (new, persist version 1) | `mode: 'classic' \| 'blitz'` (default `blitz`), `rivals: 1 \| 2 \| 3` (`3`), `difficulty: 'easy' \| 'normal' \| 'hard'` (`normal`), `character: CharacterId \| 'random'` (`random`); all required after sanitize | `setupStore` |
| `LEGAL_URLS` | none (code constant) | `privacy`, `terms`: `string \| null`, `null` until #19 | `src/services/legal.ts` |

No relations. Each record is replaced whole by `persist`. Deleting the app deletes them.

**State transitions**: none beyond on and off per toggle. A legal row is hidden (`null`) or shown (`https` URL), decided at build time.

**API surface** (routes, components and functions):

| Surface | Kind | Key inputs | Key outputs | Access | Key errors |
|---|---|---|---|---|---|
| `/settings` | route (form sheet) | none | `SettingsScreen` | any variant | none |
| Home `settings-button` | control | tap | `router.push('/settings')` behind the Play guard | any | push throws: guard reopens, `reportError({ area: 'home', action: 'settings' })` |
| `Toggle` | component | `label`, `value`, `onChange`, `testID` | role `switch`, checked state | any | none |
| `openLegalPage(kind)` | service | `'privacy' \| 'terms'` | opens the page | URL must be set | browser throws: `Linking.openURL`; that throws: `reportError` |
| `sanitizeSetup(stored)` | pure function | `unknown` | `SetupValues` | none | never throws |
| `getAppInfo()` | service, `src/services/appInfo.ts` | none | `{ version: string \| null; build: string \| null; isExpoGo: boolean }` | none | none (nulls when unknown) |
| `appVersionLabel(info)` | pure helper in `src/ui/settings/`, called by `SettingsScreen` | `getAppInfo()` result | the caption string | none | none |
| `isLegalUrl(url)` | pure function in `legal.ts` | `string \| null` | boolean (trimmed, starts with `https://`) | none | none |
| `goHome()` | helper, `src/ui/navigation.ts` | none | `router.back()` or `router.replace('/')` | none | none |
| `resetSetupForTests()` | test helper in `setupStore.ts` | none | fresh memory storage, default setup | tests only | none |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Toggle rows | on or off per row | `settingsStore` (`useSettings`), spec 0012 |
| Toggle effect | stop voices, fade music, mute haptics | existing `settingsStore` subscription in `src/services/audio/`, spec 0012 AC-1 |
| Toggle cue | tap sound and tick | `playPressCue('tap')`, which reads the new prefs |
| How to play | drill list route | `/tutorial?replay=1`, spec 0013 AC-15 |
| Privacy, Terms rows | whether shown, URL | `LEGAL_URLS` in `src/services/legal.ts`, set by #19 |
| Version line | version | `Constants.expoConfig?.version` (from `app.config.ts`) |
| Version line | build number | `expo-application` `nativeBuildVersion` |
| Version line | whether in Expo Go | `Constants.executionEnvironment` |
| Home first frame | saved setup | `setup.last` via `kvStorage`, synchronous hydrate |
| Setup fallback | defaults per field | `initialSetupState` |
| Setup after the first run | Blitz, 2 rivals, Easy | `FIRST_MATCH`, written by `startFirstMatch` (spec 0013 AC-12) |
| Toggle motion | spring or Reduce Motion timing | `snappy` spring via `useMotion()` |
| Toggle colors and sizes | on color, off opacity, track and thumb | new `toggle.*` tokens |
| Gear placement | top inset | the existing `SafeAreaView` on Home |

**Key invariants**:
- A legal row is never shown with a `null` or non `https` URL.
- `setupStore` always holds valid `SetupValues` after hydrate; one bad field never resets the others.
- Settings adds no storage for audio; `settingsStore` stays the only owner of `prefs.audio`.
- Opening Settings or the drill list from it never writes the tutorial record and never starts a match.
- Routes stay thin; `expo-web-browser` and `expo-application` are called only from `src/services/` (`legal.ts`, and a small `appInfo.ts` for the version and build).

**Security model**: no accounts, no network writes, no personal data. Stored values are game preferences. The only outbound action is opening a public `https` page the player chose to read.

**Critical test scenarios**:
- Happy path: Home gear opens the sheet, Music off fades the loop and the row reads unchecked, close returns to Home, verifies **AC-1**, **AC-2**, **AC-4**
- Restart: write a setup and prefs, recreate both stores over the same storage, Home shows the saved setup on its first render, verifies **AC-8**, **AC-4**
- Failure case: `openBrowserAsync` rejects, `Linking.openURL` is called; both reject, `reportError` is called once and the row still works, verifies **AC-6**
- Hidden legal: with both URLs `null` neither row renders; with a `http://` URL the row stays hidden, verifies **AC-6**
- Broken record: `setup.last` holds `{ rivals: 7, mode: 'classic' }`, the store gives 3 rivals and Classic, verifies **AC-8**
- Accessibility: each toggle reports role `switch` and its checked state; the gear and close have labels and 44 pt targets, verifies **AC-1**, **AC-3**

## Build plan

Skateboard: a working Settings on your iPhone first, then memory, then the About rows, then proof.

1. [x] **Settings you can use, on your iPhone.** The `Toggle` component with `toggle.*` tokens, the DESIGN.md entry and a gallery sample; the Home gear with the shared guard; `src/app/settings.tsx` and the form sheet in `_layout.tsx`; `SettingsScreen` with the Sound and Help groups and the close button; the shared `goHome()` swapped into its four existing copies; the How to play `replace`. Jest for each. Run it in Expo Go. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**.
2. [x] **Remembered setup.** `persist` on `setupStore` under `setup.last`, `sanitizeSetup` with its unit tests, `resetSetupForTests()` swapped into the five test files, a test that the tutorial's first match setup is remembered, the restart simulation for both stores. Satisfies **AC-8**.
3. [x] **About group.** `npx expo install expo-web-browser expo-application`, then check `openBrowserAsync` and `nativeBuildVersion` against the SDK 58 docs. Add `src/services/legal.ts` (null URLs, open with fallback and report) and `src/services/appInfo.ts`, the legal rows and the version line, with tests that inject URLs. Satisfies **AC-6**, **AC-7**.
4. [ ] **Proof.** `e2e/settings.yaml` with the skip tutorial subflow, syntax checked; the iPhone check in Expo Go; record the owed dev build restart check and Maestro run beside #13's held EAS build. Satisfies **AC-9**.

## Consequences

**Positive**:
- #13's prefs and #14's replay finally have a player facing home, closing both done bars.
- Returning players skip four taps every session.
- #19 only edits two strings to make the legal rows appear.
- The neon `Toggle` is reusable for later settings (#16, the accessibility pack).

**Negative / tradeoffs**:
- Two new native modules (`expo-web-browser`, `expo-application`) join the next EAS dev build; both are in Expo Go, so nothing blocks today.
- Until #19, the build has no in app privacy link; a store submission without it would be rejected, so #19 must land before any store release.
- Persistence cannot be proven on device until the dev build exists (Expo Go uses memory).
- A sheet at 60% fits today's rows; #16 and #18 rows (profile, restore purchase) may force a full screen route later.
- Saving every chip tap means a setup you only browsed is what comes back.

**Neutral**:
- Spec 0006's Follow-ups on persistence and the Settings entry point are settled here.
- Settings is not reachable mid match.

## Follow-up

- [ ] Owed with the next EAS dev build (shared with #13's held build): kill and reopen the app on your iPhone and confirm the toggles and the setup were kept, and run `maestro test e2e/settings.yaml`.
- [ ] #19 Store listing & legal: set both `LEGAL_URLS` to the published `https` pages and confirm both rows open them; add "privacy and terms rows live" to its done bar.
- [ ] #18 Ads & remove ads: a Restore purchase row will likely live in this sheet; decide the sheet vs full screen question then.
- [ ] #16 Profile, XP & unlocks: if characters become lockable, `sanitizeSetup` must also send a saved but locked character back to `random`.
- [ ] Spec 0006: mark its two #15 Follow-ups done when this ships. Spec 0012 and 0013: tick their #15 Follow-ups.
- [ ] `/sync`: the 2026-12-06 search found no Agent Skill or MCP server for `expo-web-browser` (only general Expo skills that mention it in passing); nothing to add to `AGENTS.md` `## Agent skills`.
