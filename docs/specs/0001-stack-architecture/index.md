# 0001. Expo app with a pure TypeScript engine, animated card views and a Skia effects layer

**Date**: 2026-12-02
**Status**: In Progress

## Summary

Blitz Deck is built as one Expo (React Native) app in strict TypeScript. The game rules live in a pure engine folder that knows nothing about React, so they can be tested and replayed exactly. Menus, HUD and the cards themselves are React Native views animated on the UI thread with Reanimated, so they stay accessible, tappable and testable. Behind and above the cards, a Skia canvas (a fast 2D graphics layer) draws the table, the neon glow and the particles, reading the same animated values, to hold 60 frames per second on mid range phones. v1 runs fully offline, saves to MMKV (fast on device storage), and ships through EAS (Expo's cloud build service) with Sentry crash reporting from day one.

## Rationale

Reasoning, the options compared, and the landscape check: see [rationale.md](rationale.md).

## Decision

**Chosen option**: Option 1: Expo + hybrid RN views and Skia canvas, pure engine core (refined after the cross check: cards are Reanimated views, Skia is the table and effects layer).

Build a single Expo app (CNG, dev builds, Expo Router) whose `src/engine/` is a pure, seeded reducer emitting events, driven by a match runner that owns real time. Cards render as Reanimated `Animated` views driven by shared values. One Skia canvas draws the table, glow and particles from those same shared values.

**Implementation skills** (installed 2026-12-02; open the one that matches the task):
- `expo-dev-client` (`expo/skills`, `.agents/skills/expo-dev-client/`): building and distributing dev clients.
- `expo-router` (`expo/skills`, `.agents/skills/expo-router/`): routes, stacks, modals.
- `expo-upgrade` (`expo/skills`, `.agents/skills/expo-upgrade/`): SDK upgrades and dependency fixes.
- `eas-update` (`expo/skills`, `.agents/skills/eas-update/`): OTA updates, channels, runtime versions.
- `eas-workflows` (`expo/skills`, `.agents/skills/eas-workflows/`): EAS CI workflow YAML.
- `sentry-sdk-setup` (`getsentry/sentry-for-ai`, `.agents/skills/sentry-sdk-setup/`): Sentry setup for React Native.
- `react-native-skia` (`tristanmanchester/agent-skills`, community, `.agents/skills/react-native-skia/`): Skia primitives, Atlas, accessibility mirroring, profiling.
- `reanimated-skia-performance` (`andreev-danila/skills`, community, `.agents/skills/reanimated-skia-performance/`): Reanimated 4.8 and worklets 0.14 patterns, jank diagnosis. It targets Skia v3; apply its 2.x compatible parts only (see the Skia row).

Each skill is linked into `.claude/skills/` as well. Both community skills were read before install and contain guidance and templates only, no scripts that run.

## Proposed stack

Versions are the latest confirmed on 2026-12-02. At scaffold time, install every Expo managed package with `npx expo install` so it resolves the versions SDK 58 expects, then record the full resolved set (Expo, RN, Reanimated, worklets, Skia, Gesture Handler, MMKV, nitro modules, Sentry, jest-expo, Maestro) in `package.json` and in the scaffold notes. That resolved set is the authority from then on.

### Foundation

| Layer | Choice | Reason |
|---|---|---|
| Platform | iOS + Android phones, **portrait locked** | One thumb play. Locking orientation halves layout and motion tuning. |
| Tablets and large screens | iOS: `supportsTablet: false` (iPads run the iPhone app). Android: large screens and foldables may ignore the lock (Android 16, API 36), so the portrait layout is **letterboxed** and centered | One layout to tune, and no store review surprise. |
| Minimum OS | The **higher** of Expo SDK 58's floor and **iOS 15.1 / Android API 26** | Mid range devices from the last ~5 years. API 26 also keeps a later move to Skia's Vulkan backend open. |
| Reference device | A **~2021 mid range Android** (Galaxy A52 class, Snapdragon 720G or similar), plus any recent iPhone | The 60fps bar is set on this class, never on a flagship. |
| Language | TypeScript, `strict` + `noUncheckedIndexedAccess` | The engine indexes hands, deck and seats everywhere, and the extra flag turns "undefined card" bugs into compile errors. |
| Framework | **Expo SDK 58** (React Native 0.88, New Architecture, Hermes) | First class tooling, config plugins for every native SDK we need, and painless upgrades. The New Architecture is mandatory at this RN version. |
| Native code | **CNG** (Continuous Native Generation: no `ios/`/`android/` in git) + **custom dev client** | MMKV, audio, ads and purchases are native modules Expo Go can't load (Expo Go does bundle Skia, but that alone isn't enough). CNG keeps SDK upgrades mechanical. |
| Package manager | **pnpm**, with `node-linker=hoisted` in `.npmrc` from day one | Fast installs, and the hoisted layout avoids Metro and native module resolution friction before it starts. |
| Repo layout | Single app. The engine sits in `src/engine/` behind an import boundary | Simplest setup. The boundary keeps the engine extractable into a package when an online game server needs it. |
| Navigation | **Expo Router** (file based routes in `src/app/`) | A handful of screens (home, setup, match, results, settings). Typed routes and deep links for free. |
| Config | `app.config.ts` with **development / preview / production** variants | Distinct app IDs per variant so all three install side by side. Non secret keys go in `EXPO_PUBLIC_*`, secrets in EAS. |
| Backend | **None in v1** (offline first) | Bots and progress live on device. Ads and purchases talk to their own SDKs. A backend arrives with online multiplayer (Deferred). |

### Game architecture

| Layer | Choice | Reason |
|---|---|---|
| Engine API | **Pure reducer + event stream**: `apply(state, move) → { state, events[] }`, plus `view(state, seat)` (what one seat may see) and `nextDeadline(state)` (the next moment a timer fires, or none) | Deterministic and serializable. Replays, headless simulation, bots and future online sync all come from these functions. The UI animates from `events`, not from state diffs. |
| Time model | **Active match time.** Every move carries `at`, the milliseconds of *active* match time when it happened. Paused time never counts, so pause and resume are invisible to the engine | Shot Clock, bomb fuse, Slam-In window and bot delays are all deterministic functions of the move list. |
| Timers | The runner calls `nextDeadline(state)` and sets **one** timer for it. When it fires, the runner sends a `tick` move stamped with that deadline. No fixed rate ticking | The move log stays small (real moves plus the few deadline ticks), and headless simulation jumps straight from deadline to deadline. |
| Input timestamps | Human moves are stamped from the **gesture event's own timestamp** on the UI thread, converted to active match time, not from when the JS thread got around to them. The runner caps each frame's time step, so a JS stall or GC pause can never time a human out | A busy JS thread can't make a fast slam lose. |
| Slam-In resolution | A slam window **closes, then resolves by `at`**. Exact ties go to the seeded RNG | Fair races, the same result on every replay. |
| Randomness | **Small seeded PRNG** (sfc32 or mulberry32), its state stored in the match state. Each bot seat gets its **own stream** derived from match seed + seat | Replays stay exact even when bots change. No dependency. The engine never calls `Math.random()` or `Date.now()`. |
| Bots | Pure policy functions `chooseMove(view(state, seat), rng)` in `src/bots/`, under the same purity rule as the engine | Bots only see what their seat may see, like the player. That's fair, and it matches how online opponents will work later. The runner adds human like delays. |
| App state | **Zustand 5** for menus, settings, profile and the match's coarse status (whose turn, scores, result). Per frame card positions do **not** live here | Selector subscriptions keep re-renders low. Motion lives in shared values (see Presentation). |
| Local storage | **react-native-mmkv 4** + its peer **react-native-nitro-modules**, with the Zustand `persist` adapter | Synchronous and very fast. Enough for settings, profile/XP, and the match snapshot. |
| Match snapshot | The **serialized engine state** plus `engineVersion`. The move log is kept for debugging and Sentry breadcrumbs only | An OTA update can change the rules, so replaying old moves on new rules would diverge. A snapshot whose `engineVersion` doesn't match is discarded and the match is abandoned (no crash). |

### Rendering, motion and media

| Layer | Choice | Reason |
|---|---|---|
| UI (menus, HUD, buttons, text) | React Native views | Accessible, native text, easy layout. |
| Cards (at most ~30 on screen) | **Reanimated `Animated` views**, each with a `testID`, an accessibility label and a native hit area | Real views are tappable, readable by screen readers and targetable by Maestro. ~30 views is well inside what mid range Android animates at 60fps. |
| Table, glow, effects | **@shopify/react-native-skia 2.x** (2.14.0 on npm), one canvas behind and above the card layer | GPU drawing with blur, shaders and blend modes for real neon glow. It reads the same shared values as the cards, so glow tracks cards exactly. Skia v3 (unscoped `react-native-skia`, Graphite) stays out until it's the normal upgrade path. |
| Presentation | `src/render/` owns a **timeline** that turns engine `events` into shared value animations. Card positions and glow live in shared values on the UI thread | One source of motion for views and Skia. React state never drives frames. |
| Coordinate space | A **390 × 844 design space**, scaled uniformly to fit inside the safe area and centered | Spec #4 and #5 lay out in one unit system for views and Skia alike. |
| Animation | **react-native-reanimated 4** + matching **react-native-worklets** | UI thread motion that stays smooth while JS runs the engine or bots. |
| Gestures | **react-native-gesture-handler** | UI thread drag to play, swipe to select chains, and instant slam taps with their own timestamps. |
| Particles | **Skia Atlas (`drawAtlas`) + pooled particles** in shared values, with a per device count budget | One draw call for hundreds of sprites, which is the only approach that scales on mid tier Android. |
| Characters & hero moments | **Candidate: Rive**, confirmed when its Release 2 feature starts, compared against Skia's Skottie (Lottie in the same canvas). Not installed in the scaffold | Rive draws on its own native surface, so Skia can't glow or blend over it, and its RN package is being rewritten. Skottie keeps everything in one canvas. |
| Audio | **Candidate: react-native-audio-api** (v1, Web Audio on device), confirmed when #13 starts | Low latency overlapping SFX and pitch shifted combo chains. Spec #13 owns the details. |
| Haptics | **expo-haptics** | First party. Spec #13 tunes the patterns. |
| Fonts / images | **expo-font**, **expo-image**. Skia text uses its own font loading (`useFonts` from Skia), so #4 loads the brand fonts for both | Spec #4 picks the actual typefaces. |
| Keep screen on | **expo-keep-awake**, active only during a match | A 6 second Shot Clock must not race the device's sleep timer. |

### Quality, build and operations

| Layer | Choice | Reason |
|---|---|---|
| Unit & engine tests | **Jest via `jest-expo`** + **fast-check** for property based tests on the engine | Property tests catch rule invariant breaks (card count conserved, never an illegal state) that example tests miss. |
| Component tests | **React Native Testing Library** | Behavior level component tests. |
| E2E | **Maestro** (YAML flows on simulator/emulator), targeting cards and controls by `testID` | Light setup and stable on Expo dev builds. It drives the real app for `/check verify`. |
| Builds & OTA | **EAS Build** + **EAS Update**, with dev / preview / production profiles | Cloud signing for both platforms, internal distribution to testers, and over the air JS fixes. Spec #20 owns channels and versioning. |
| Crash reporting | **@sentry/react-native** (v8) with its Expo config plugin, **in the scaffold**: one DSN per variant, **tracing and session replay off**, source map upload token stored as an EAS secret | Testers' crashes arrive with symbolicated traces from the first preview build, at no frame cost. **#17 owns** consent gating (UMP/ATT) and analytics. |
| Ads & purchases | **Deferred to spec #18.** CNG supports both AdMob (`react-native-google-mobile-ads`) and an IAP SDK via config plugins | #18 is GA tier and owns consent, mediation, and the RevenueCat vs `expo-iap` choice. Nothing here blocks either. |
| App ID | **Placeholder** `com.example.blitzdeck` (+ `.dev`, `.preview` suffixes) | The final reverse domain ID is set in #20 before the first store build. Changing it before publishing costs nothing. |

### Folder layout

```
src/
  app/          Expo Router routes (thin: compose screens, no game logic)
  engine/       PURE TypeScript: state, moves, rules, events, view(), nextDeadline(), PRNG
  bots/         PURE bot policies (same import rule as engine)
  match/        match runner (imperative shell): active clock, deadline timer, bot scheduling, pause/resume, snapshot
  render/       presentation timeline, card views, Skia table/glow layer, particle system (Atlas + pool)
  ui/           RN components: buttons, panels, HUD, screens' building blocks
  stores/       Zustand stores (match status, settings, profile) + MMKV persist adapter
  services/     thin wrappers: storage, haptics, audio, sentry, (later) ads, iap
assets/         fonts, images, sounds
e2e/            Maestro flows
```

### Load bearing rules the build must honor

1. **Engine purity.** Files in `src/engine/` and `src/bots/` import only from each other and the TS standard library. No `react`, `react-native`, `expo*`, `zustand`, timers, `Date.now()` or `Math.random()`. Enforce it with an ESLint `no-restricted-imports` / `no-restricted-globals` override on those folders (wired by #2 `/audit`).
2. **Import direction.** `match/` may import `engine/`, `bots/`, `stores/` and `services/`, but never `render/`, `ui/` or `app/`. `render/` and `ui/` never import `bots/` and never call `apply` directly; they send moves through the runner. Enforce it with the same ESLint setup.
3. **Serializable state.** Match state and moves are plain JSON (no classes, Maps or functions), so snapshots, replays and future network sync work.
4. **Truth vs presentation.** The engine state is the truth. The UI shows a *presented* state that catches up by playing the event queue as animations. Player input is checked against engine truth. Spec #5 decides exactly when input opens relative to the queue.
5. **Presentation budget.** A data table in `src/match/` gives each event type its on screen duration. The runner starts the Shot Clock and opens slam windows only once the queued events' budget has elapsed, and never waits on UI thread completion callbacks. When the queue runs long, it fast forwards (shortened durations). A slam interrupts the queue and jumps it to the present. Spec #5 tunes the numbers.
6. **UI thread for motion.** Per frame animation, particles and gestures run in worklets. React state updates never drive per frame motion.
7. **Pause on interruption.** When `AppState` leaves `active` (including iOS `inactive`: control center, system dialogs, ad overlays) or the Android window loses focus, the runner pauses: active time freezes, so the Shot Clock and bomb fuse stop. It writes the snapshot to MMKV, and on return shows a pause overlay (resume tap, no catching up). The back gesture or button on the match screen opens the same pause overlay, with a quit option, and never silently unmounts the match.

### Scaffold must prove (this feature's "done when")

- The empty Expo Router app boots on an **iOS simulator or device** and an **Android emulator or device**, as a dev client build.
- A throwaway **render spike** screen (deleted or hidden before Release 1 ships) runs on the **reference Android device in a release (or preview) build**: one Skia canvas with **~300 Atlas particles** plus one **draggable card view** with a Skia glow that follows it, driven by Reanimated and Gesture Handler. Fewer than **1% janky frames** over a 30 second drag in `adb shell dumpsys gfxinfo`. The target is 60fps, also on 120Hz screens.
- Sentry receives a test error from a preview build with a readable stack trace.
- `tsc --noEmit` passes under the strict settings above.

## Consequences

**Positive**:
- The engine (#3) can be built, simulated and property tested with no device at all, and bots (#6) reuse it directly.
- Every twist that depends on time (#10 Slam-In, #11 Shot Clock, #12 Bomb) has one deterministic home and one clock contract, so fairness bugs are reproducible from the move log.
- Cards are real views, so accessibility, hit testing and Maestro flows work without a mirror layer.
- The rendering path is proven at the scaffold stage, before UI work is built on it.
- Moving to online multiplayer later means lifting `src/engine/` into a shared package. Online play still needs real work: the server must issue the deadlines and stamp move times, not each client.

**Negative / tradeoffs**:
- Two rendering layers (views and Skia) must stay visually aligned through the shared coordinate space. Spec #4 defines tokens that both consume.
- Skia and Reanimated worklets have a learning curve, and UI thread errors are less friendly than JS ones.
- CNG + dev client means every native dependency change needs a new dev build (minutes, not seconds).
- Playing events as animations adds a presentation layer that must stay in sync with engine truth. This is the most likely source of "UI shows the wrong card" bugs.
- A snapshot from an older `engineVersion` is dropped after a rules changing update, so a player can lose one paused match.
- EAS free tier build queues can be slow. Heavy iteration may need a paid plan or local `expo run:*` builds.

**Neutral**:
- Rive and react-native-audio-api are candidates, confirmed when their features start (Release 2 and #13).
- Ads/IAP SDK choice stays open until #18.

## Follow-up

- [ ] **Version pinning.** Reanimated 4.8.0 requires `react-native-worklets` 0.14.x and RN 0.87 to 0.89. Let `npx expo install` pick them, confirm SDK 58 is still the latest stable on scaffold day, and check that `react-native-nitro-modules` resolves for MMKV 4.
- [ ] **Clock source check (scaffold).** Confirm how a gesture event's timestamp converts to the JS side's monotonic clock on both platforms, and record the conversion in `src/match/`.
- [ ] **#2 Coding standards (`/audit`)**: record this stack in root `AGENTS.md`, wire the purity and import direction lint rules (rules 1 and 2), and add the installed skills above to `AGENTS.md` `## Agent skills` (`/audit` and `/sync` own that file).
- [ ] **#4 Design system**: tokens usable from both RN styles and Skia paints, and fonts loaded for both.
- [ ] **#5 Match table**: presentation durations, the fast forward rule, and when input opens.
- [ ] **#17 Analytics & consent**: consent gating for Sentry and analytics.
- [ ] **#18 Monetization**: RevenueCat's agent toolkit (`revenuecat/ai-toolkit`) is worth checking if RevenueCat wins over `expo-iap`.
- [ ] **#20 Build & release**: final app ID, EAS channels, versioning.
- [ ] **MCP servers** (optional; connecting is a step only you can run, and the tools are used automatically once connected). Recommended:
  - Expo: `claude mcp add --transport http expo https://mcp.expo.dev/mcp`
  - Sentry: `claude mcp add --transport http sentry https://mcp.sentry.dev/mcp`
  - Maestro: `claude mcp add maestro -- maestro mcp` (after the Maestro CLI is installed)
- [ ] **CLIs to install during the scaffold**: `npm i -g eas-cli`; Maestro via `curl -Ls https://get.maestro.mobile.dev | bash` (needs Java 17+); `@sentry/cli` only if the Expo plugin's built in upload isn't enough.
- [ ] **Declined during discovery**: `limrun-maestro-testing` (tied to a paid cloud iOS simulator). No Zustand skill was available. Flag both for the `Declined:` line in `AGENTS.md`.
