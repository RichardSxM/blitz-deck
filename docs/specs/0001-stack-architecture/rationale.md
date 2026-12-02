# 0001. Rationale: stack and architecture

Decision record for [index.md](index.md). `/develop` builds from `index.md`, and this file explains why.

## Context

Blitz Deck is an original, fast, neon arcade card game for iOS and Android. It's the flagship title of a new AI gaming agency, so the quality bar is very high, and there's no fixed deadline. v1 is solo play against AI bots. Online multiplayer comes later. Money comes from ads plus a one time remove ads purchase (basis: `docs/scope/scope.md`, product calls).

Three forces shape the stack. First, **feel**: the game lives or dies on card motion, neon glow and particle bursts at a steady 60 frames per second on ordinary mid range phones, with one thumb input that responds instantly (drag to play, swipe to chain, out of turn slam taps). Second, **correctness under time pressure**: four twists (combo chains, Slam-In, a ~6 second Shot Clock, a ticking bomb) depend on timing and races, and they must be fair, reproducible and testable. The scope requires a full match to be simulated headless from a seed. Third, **future reach**: the same rules must later run for online play, and ads plus purchases need native SDKs.

The engineer has already made the platform call: native React Native with Expo, over a web app (basis: project decision record, 2026-12-02). They also confirmed portrait phones, mid range devices from the last ~5 years, and a fully offline v1 with no backend. The team is small and AI assisted, so operational simplicity matters: no servers to run in v1, and as few native toolchains to hand maintain as possible.

If this isn't decided now, every Foundation and Release 1 feature (engine, design system, match table, bots) would pick its own conventions, and a wrong rendering bet would only surface after the match table was built on it.

## Options considered

All four options assume Expo / React Native, which is a fixed product call. Option 4 records the road not taken at the platform level.

### Option 1: Expo + hybrid RN views and Skia canvas, pure engine core

RN views for menus and HUD. One Skia canvas for the table, glow and particles, animated on the UI thread by Reanimated 4 and Gesture Handler. A pure, seeded reducer engine emits events, and a match runner owns ticks and bots. Zustand + MMKV, EAS, Sentry.

**Pros**:
- Real GPU effects (blur, shaders, blend modes, Atlas sprites) at 60fps without leaving React Native (basis: Skia + Reanimated UI thread pattern).
- Native accessible UI where it matters (menus, settings, text).
- Engine is framework free: headless simulation, property tests, replays, future server reuse (basis: functional core, imperative shell).

**Cons**:
- Two rendering worlds to style and debug.
- Worklet and Skia learning curve, and UI thread errors are harder to read.
- Requires dev builds (no Expo Go).

### Option 2: Expo + RN views and Reanimated only

Every card is an animated RN `View`. Glow uses shadows and images, particles are Animated views.

**Pros**:
- One rendering model, the simplest mental model and debugging.
- Fewer native dependencies.

**Cons**:
- Real neon bloom isn't achievable with views. Faked glow with images looks flat.
- Each particle is a native view, so frames drop above roughly 50 to 100 on mid tier Android, which misses the core "feel" force.

### Option 3: Expo + WebGL engine (expo-gl with PixiJS or three.js)

Render the whole table through a WebGL context with a mature 2D/3D game library.

**Pros**:
- Game engine features (scene graph, sprite batching, filters) out of the box.
- Large ecosystem of web game knowledge.

**Cons**:
- An extra runtime layer with weaker React Native integration (gestures, layout, accessibility bridged by hand).
- `expo-gl` gets less investment than Skia in the current RN ecosystem, which is an upgrade risk.
- Larger bundle and slower startup.

### Option 4: A dedicated game engine (Unity, Godot, or Flutter + Flame)

Leave React Native for an engine built for games.

**Pros**:
- Best in class rendering, particles and tooling for games.
- Mature ads/IAP plugins.

**Cons**:
- Contradicts the engineer's platform decision (Expo).
- Different language and toolchain from the agency's JavaScript workflow and skills, so AI assisted development loses most of its leverage.
- Heavier binaries and a different store and update pipeline (no OTA JS updates).

## Rationale

Option 1 is the only one that meets the **feel** force without leaving the chosen platform. Option 2 fails it outright: neon glow and particle bursts are the brand, and views can't deliver them at 60fps on mid tier Android. Option 3 can draw the effects, but it bolts a second runtime onto React Native and gives up the tight UI thread link between gestures, Reanimated and drawing that makes slam taps and chain swipes feel instant. Option 4 is a better game engine, but it discards the platform decision and the agency's JavaScript centered AI workflow, which is the team's main productivity lever.

The **correctness under time pressure** force drives the engine design more than any library. A pure reducer that emits events, with logical time fed in as `tick` moves and a seeded PRNG stored in state, makes every race (Slam-In ties, Shot Clock expiry, the bomb's fuse) a deterministic function of `seed + moves`. That gives the headless simulation the scope's GA tier engine (#3) demands, cheap property tests, exact bug repros from Sentry breadcrumbs, and a clean path to server authoritative online play later (basis: deterministic lockstep and replay by input log). The alternative, UI timers calling the engine, was rejected because pause on background and fairness tests become fragile.

Everything else follows **operational simplicity for a small team**. Offline first means no server to run, secure, or pay for in v1. Zustand + MMKV is the smallest state and persistence pair that is fast enough. Expo Router, EAS and CNG keep native upgrades mechanical. Sentry goes in on day one because tester crashes without symbolicated traces waste far more time than the setup costs. Rive, audio, ads and IAP are chosen or reserved but installed only when their features begin, so the skateboard stays lean (basis: Skateboard build approach, `docs/scope/scope.md`).

The engineer picked the recommended option on every layer, so there are no overrides to note.

**Refined after the cross check** (Sonnet, 2026-12-02; the engineer applied every recommended fix). The biggest change: cards became Reanimated views instead of Skia drawings, with Skia kept as the table, glow and particle layer. Drawn cards had no accessibility nodes, no native hit testing and nothing Maestro could target, and ~30 animated views is well within the mid range budget. The clock contract was also made explicit: moves stamped with active match time from the gesture timestamp, one deadline timer instead of fixed rate ticks, Slam-In resolved by `at` with seeded tie breaks, bots limited to `view(state, seat)`, and snapshots saved as state plus `engineVersion` so an OTA rules change can't make a replay diverge. Rive and audio moved from chosen to candidate, and the Skia v3 contingency was dropped in favor of the scoped 2.x line, since both installed Skia skills treat v3 Graphite as opt in.

## References

**Project sources**:
- `docs/scope/scope.md`: product calls, Skateboard approach, Beta default tier, GA tier for #3 and #18, feature #1 "done when".
- Blitz Deck v1 decision record (2026-12-02): native Expo over PWA, bots first, neon arcade look.

**Practices & standards**:
- Functional core, imperative shell (pure engine, effectful match runner).
- Deterministic simulation via seeded PRNG and input logs (replay and lockstep).
- Property based testing for invariants.
- UI thread animation (worklets) for 60fps input and motion in React Native.
- Sprite batching (Skia Atlas) for particle systems.
- Continuous Native Generation (Expo config plugins over committed native folders).
- React Native New Architecture (mandatory from RN 0.82, per Expo's New Architecture guide; not fetched).

**Links** (web verified during the landscape check, 2026-12-02):
- Expo SDK 58 changelog: https://expo.dev/changelog/sdk-58
- @shopify/react-native-skia on npm (2.14.0): https://registry.npmjs.org/@shopify/react-native-skia/latest
- react-native-reanimated on npm (4.8.0): https://registry.npmjs.org/react-native-reanimated/latest
- Zustand on npm (5.1.0): https://registry.npmjs.org/zustand/latest
- react-native-mmkv on npm (4.3.2): https://registry.npmjs.org/react-native-mmkv/latest
- react-native-audio-api on npm (1.0.2): https://registry.npmjs.org/react-native-audio-api/latest
- react-native-google-mobile-ads on npm (17.4.0): https://registry.npmjs.org/react-native-google-mobile-ads/latest
- @sentry/react-native on npm (8.37.0): https://registry.npmjs.org/@sentry/react-native/latest

### Landscape check (2026-12-02)

Run once, on a low cost model, during the design conversation.

- Expo SDK 58 (released 2026-10-15) ships RN 0.88. The New Architecture is mandatory (SDK 54 was the last with the Old Architecture).
- Skia: the scoped `@shopify/react-native-skia` is at 2.14.0 (peers RN ≥0.78, Reanimated ≥4, worklets ≥0.7). A v3 exists under the unscoped name `react-native-skia` with a Graphite backend (Android API 26+ with Vulkan 1.1, iOS 15.1+), per the two Skia agent skills installed during discovery. Not adopted: the spec pins 2.x.
- Reanimated 4.8.0 requires worklets 0.14.x and RN 0.87 to 0.89.
- `expo-iap` (3.3.5 seen) is replacing `react-native-iap`. Relevant to #18.
- Unconfirmed in the check: expo-router major, exact OS minimums, gesture-handler major, XState/Jotai/Legend State versions, expo-audio status, jest-expo/Maestro versions.
