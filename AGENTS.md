# Blitz Deck

This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Stack

- **Language / Runtime**: TypeScript 6 (`strict` + `noUncheckedIndexedAccess`), Hermes, New Architecture
- **Framework**: Expo SDK 58 (React Native 0.88, React 19.3), Expo Router, CNG with a custom dev client (Expo Go is not enough)
- **Key dependencies**: Reanimated 4.7 + worklets 0.13, @shopify/react-native-skia 2.14, Gesture Handler 3.3, @sentry/react-native 8. Added just in time: Zustand 5 + MMKV 4, jest-expo + fast-check, Maestro
- **Package manager**: pnpm, `nodeLinker: hoisted` in `pnpm-workspace.yaml`
- Full decision: [spec 0001](docs/specs/0001-stack-architecture/index.md). Resolved versions: README scaffold notes.

## Build approach

Skateboard: make the core match playable and fun first, then grow it release by release, shippable at every step.

## Specs

Stored in `docs/specs/`, one folder per decision: `docs/specs/NNNN-title/index.md` (plus `rationale.md`, `verify.md`). Scope: `docs/scope/scope.md`.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

Project scripts: `pnpm check` runs lint (zero warnings allowed), the Prettier check and the typecheck. `pnpm format` and `pnpm lint:fix` fix what they can. A husky `pre-commit` hook runs lint-staged and the typecheck on every commit.

Tests: `pnpm test` runs Jest (jest-expo, RNTL, fast-check; tests in `__tests__/` beside the source, helpers in `__tests__/support/`). The bot arena suites (`arena.test`, `arenaMeasure`) take about a minute; skip them while iterating with `npx jest src --testPathIgnorePatterns /__tests__/support/ /bots/__tests__/arena`. Maestro flows live in `e2e/` and need a dev build. `jest.setup.js` swaps in the worklets mock, and a worklet captures `scheduleOnRN` when the component renders, so spy on it (`jest.spyOn(Worklets, 'scheduleOnRN')`) before the first render, never after.

Sounds: the sound effects and music loops are synthesized from code, not downloaded. `python3 scripts/synth-sfx.py` writes `assets/sounds/sfx/`, and `python3 scripts/synth-music.py` writes `assets/sounds/music/` (standard library only, deterministic). To change a sound, edit its function and render it again; credits live in `assets/sounds/CREDITS.md`.

Art: the unlockable card backs and tables are SVG sources in `assets/art/src/`, baked to PNG at 1x, 2x and 3x in `assets/art/backs/` and `assets/art/tables/` by `pnpm bake:art` (`scripts/bake-art.mjs`, `@resvg/resvg-js`, deterministic). To change a look, edit its SVG and bake again, never the PNGs by hand; keep each table's `bg` and `bgCenter` tokens in step with its art.

## Git

- integration: on
- branch prefix: feat/
- commit: per-milestone
- Never push without asking. Never commit `SENTRY_AUTH_TOKEN` or `.env` files.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.config.ts` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
- Engine purity: `src/engine/` and `src/bots/` import only from each other and the TS standard library. No `react`, `react-native`, `expo*`, `zustand`, timers, `Date.now()` or `Math.random()` (use the seeded PRNG).
- Import direction: `src/match/` may import `engine/`, `bots/`, `stores/`, `services/`, never `render/`, `ui/`, `app/`. `render/` and `ui/` never import `bots/` and send moves through the runner, never calling `apply` directly.
- `eslint.config.js` enforces the engine purity and import direction rules, so a lint error there means the design is being broken: fix the import, don't disable the rule. Keep ESLint on 9 until `eslint-plugin-react` and `eslint-plugin-import` (inside `eslint-config-expo`) support 10.
- Prettier formats code, JSON and YAML only. It skips `*.md`, so docs, specs and the scope are never reflowed.
- Match state and moves are plain JSON (no classes, Maps or functions).
- Per frame motion, particles and gestures run in worklets on the UI thread. React state and Zustand never drive frames.
- Routes in `src/app/` stay thin; native SDKs are wrapped in `src/services/`. Import with the `@/` alias (`@/*` → `src/*`). Dev only screens redirect away in the production variant.
- Local Expo modules live in `modules/` (today `other-audio`, iOS only) and are wrapped in `src/services/` like any native SDK. A change there needs a new dev build.
- Persisted stores save through `kvStorage` in `src/stores/persist.ts`: MMKV on dev and production builds, memory in Expo Go (values reset on reload). Each store sanitizes its record field by field from both `migrate` and `merge`, and a storage fault never throws to the UI.
- Every interactive control gets a `testID` and an accessibility role (Maestro targets `testID`). Never commit `SENTRY_AUTH_TOKEN`.
- Design system: build all UI to [`docs/DESIGN.md`](docs/DESIGN.md) (art direction and the product bar); token values live in `src/ui/theme/tokens.ts`, and a drift test keeps the two in step.

## Agent skills

- [expo-dev-client](.agents/skills/expo-dev-client/): `expo/skills`, building and distributing dev clients
- [expo-router](.agents/skills/expo-router/): `expo/skills`, routes, stacks, modals
- [expo-upgrade](.agents/skills/expo-upgrade/): `expo/skills`, SDK upgrades and dependency fixes
- [eas-update](.agents/skills/eas-update/): `expo/skills`, OTA updates, channels, runtime versions
- [eas-workflows](.agents/skills/eas-workflows/): `expo/skills`, EAS CI workflow YAML
- [sentry-sdk-setup](.agents/skills/sentry-sdk-setup/): `getsentry/sentry-for-ai`, Sentry setup for React Native
- [react-native-skia](.agents/skills/react-native-skia/): `tristanmanchester/agent-skills` (community), Skia canvas, Atlas, profiling
- [reanimated-skia-performance](.agents/skills/reanimated-skia-performance/): `andreev-danila/skills` (community), worklets and jank diagnosis. Written for Reanimated 4.8 / worklets 0.14 / Skia v3: use only what fits the installed 4.7 / 0.13 / Skia 2.14
- [expo-animation](.agents/skills/expo-animation/): `expo/skills`, Reanimated, Gesture Handler and haptics motion decisions
- [impeccable](.agents/skills/impeccable/): `pbakaus/impeccable` (community), design critique, audit and polish (used for the DESIGN.md sign off)
- [game-ui-ux](.agents/skills/game-ui-ux/): `gamedev-skills/awesome-gamedev-agent-skills` (community), game HUD and menu layout, safe areas, accessibility minimums
- [mobile-app-ui-design](.agents/skills/mobile-app-ui-design/): `ceorkm/mobile-app-ui-design` (community), mobile screen and flow design conventions
- [audio](.agents/skills/audio/): `software-mansion-labs/skills`, react-native-audio-api playback, effects and audio sessions
- [web-audio-api](.agents/skills/web-audio-api/): `software-mansion/react-native-audio-api`, Web Audio spec reference for that library
- [add-haptics](.agents/skills/add-haptics/): `khadinakbarlabs/expo-mobile-app-builder` (community), expo-haptics feedback
- [react-native-mmkv](.agents/skills/react-native-mmkv/): `margelo/react-native-skills`, MMKV 4 instances, storage and the zustand integration
- [zustand-persist-state](.agents/skills/zustand-persist-state/): `bkjain655/agent-skills` (community), Zustand `persist`, rehydration and migrations. Written for the web (localStorage): use only the parts that fit `kvStorage`
- [resvg](.agents/skills/resvg/): `yankeeinlondon/rusty-biscuit` (community), SVG to PNG rendering with resvg, used by `pnpm bake:art`. Written for the Rust crate: use only what fits `@resvg/resvg-js`

Declined: limrun-maestro-testing
MCP servers: expo (connected), sentry (connected), maestro (connected)

## Context files

<!-- Nested AGENTS.md files are listed here as they are created. Area rules live in each `src/<area>/README.md` for now. -->
