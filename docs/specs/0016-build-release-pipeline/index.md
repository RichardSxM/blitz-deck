# 0016. Build and release pipeline, local first, store stages switched on by accounts

**Date**: 2026-12-07
**Status**: Proposed

## Summary

Blitz Deck gets a pipeline that grows in stages. First, free local builds on the new Mac's iOS simulator plus one script that runs every Maestro flow, so the features waiting on a dev build (#5, #7 to #16) can finally close their checks. Next, GitHub Actions runs the checks and tests on every pull request. The store stages (TestFlight and App Store builds, over the air updates, Android) are written now but switch on only when the paid Apple and Google accounts exist, near launch.

## Requirements

**User stories**:
- As the developer, I want one command to build Blitz Deck for the simulator, so I can prove features without Expo Go's limits.
- As the developer, I want one command to run every Maestro flow on a fresh build and tell me what failed, so owed checks stop piling up.
- As the developer, I want every pull request checked in the cloud, so a broken main never surprises me.
- As the developer near launch, I want one command that produces a store ready build and sends it to TestFlight, so releasing is routine, not an event.

**Acceptance criteria**:

*Stage 1: identity and the new Mac (free, now)*
- **AC-1**: The production app ID is `com.blitzdeck.game`, preview is `com.blitzdeck.game.preview`, development is `com.blitzdeck.game.dev`, set from one `BASE_ID` in `app.config.ts`. No `com.example.blitzdeck` remains in the repo (flows, subflows, tests, `e2e/README.md`, code comments) except the history folders `docs/specs/`, `docs/reviews/` and `docs/.agent-cache/`.
- **AC-2**: `pnpm setup:check` reports, in plain lines, whether the Mac has everything a local iOS build and a Maestro run need: Xcode at or above the SDK 58 floor (26.4) selected by `xcode-select` with its first launch step done, an installed iOS simulator runtime, CocoaPods if the SDK 58 local iOS build docs still require it, Node matching `.nvmrc`, pnpm matching `packageManager`, Maestro at or above the minimum version that supports `--test-output-dir`, and Java 17 or newer (from `java -version`). It exits non zero and names each missing piece with its install hint.

*Stage 2: local simulator builds (free, now)*
- **AC-3**: `pnpm build:ios:dev` makes the development variant dev client (Debug, loads JS from Metro) and installs it on the target simulator.
- **AC-4**: `pnpm build:ios:e2e` makes the e2e build: the development variant in Release with the JS inside, under its own identity (ID `com.blitzdeck.game.dev.e2e`, name "Blitz Deck (E2E)", scheme `blitzdeck-e2e`). It installs beside the dev client, and neither replaces the other. Sentry stays off in the e2e build, so test runs never reach the dashboard.
- **AC-5**: Both local builds succeed with `SENTRY_AUTH_TOKEN` removed from the build's environment, and the build log shows the Sentry source map upload skipped.
- **AC-6**: Each successful local build records, per build kind in a gitignored file, the iOS native fingerprint it was built from and, for the e2e kind, a hash of the JS inputs bundled into it. `pnpm devbuild:status` prints, for each kind, `fresh`, `stale (native)` (with the changed fingerprint sources), `stale (JS)` (e2e only, with the changed paths), or `none yet`, plus the rebuild command when not fresh.

*Stage 3: the e2e runner and the smoke run (free, now)*
- **AC-7**: `pnpm e2e:ios` refuses to run when the e2e build is missing or stale: it prints why and the rebuild command, runs no flow, and exits non zero.
- **AC-8**: On a fresh e2e build, `pnpm e2e:ios` runs every top level flow in `e2e/` except those tagged `device-only` (or only the flows named as arguments, by file name without `.yaml`; an unknown name exits 1 before anything runs), passing the e2e app ID, scheme and simulator to each, with a 10 minute limit per flow. Deep links get past the iOS "Open in" prompt. No flow hardcodes an app ID outside its `APP_ID` fallback. A failing or timed out flow does not stop the rest. At the end it prints one line per flow (pass or fail), keeps each flow's Maestro output in a gitignored folder, and exits non zero if any flow failed.
- **AC-9**: Smoke proof on the new Mac: `pnpm e2e:ios match` passes on a fresh e2e build. That build also proves the `modules/other-audio` Swift module compiles.

*Stage 4: CI (free, now)*
- **AC-10**: A GitHub Actions workflow runs on every pull request and every push to `main`: installs with the frozen lockfile, then `pnpm check`, then the full `pnpm test` with the arena suites included. Any failure turns the run red. A newer push cancels the older run on the same branch, and a run stops after 20 minutes. The workflow uses no secrets.

*Stage 5: store builds (switches on with the Apple Developer account)*
- **AC-11**: The user facing version is semver, set by hand in `app.config.ts` per store release. Build numbers stay remote and count up automatically on production builds.
- **AC-12**: `pnpm release` fetches `origin`, refuses unless the working tree is clean, the branch is `main` and level with `origin/main`, then runs `pnpm check` and `pnpm test`, then makes an EAS production build for iOS and submits it to TestFlight. Signing credentials are EAS managed. The build uploads source maps to Sentry with `SENTRY_AUTH_TOKEN` read from an EAS secret environment variable, never from a file.
- **AC-13**: With the Apple account, an EAS `development` build installs on the registered iPhone 11 (internal distribution), so the owed on device perf runs can happen.

*Stage 6: over the air updates (switches on at launch)*
- **AC-14**: `expo-updates` is installed with the `fingerprint` runtime version policy, the `production` build profile uses the `production` channel, and `pnpm update:prod "<message>"` publishes the current `main` to it. An update never reaches a build whose native fingerprint differs.

*Stage 7: Android (switches on with an Android device or the Play account)*
- **AC-15**: `pnpm release` also builds an Android App Bundle and submits it to the Play internal testing track; `pnpm release --platform ios|android` limits it to one platform. Before the first Android submission, the 60fps stress scene and the render spike pass on a ~2021 mid range Android (specs 0001 and 0003).

## Decision

**Chosen option**: Option 2: Local first, staged pipeline (see `rationale.md`).

Build and test on the new Mac's simulator for free now, run checks on GitHub Actions, and write the store, update and Android stages as later stages that switch on when their accounts or devices exist.

**Implementation skills**: `expo-dev-client` (`expo/skills`, `.agents/skills/expo-dev-client/`) · `eas-app-stores` (`expo/skills`, `.agents/skills/eas-app-stores/`) · `eas-update` (`expo/skills`, `.agents/skills/eas-update/`) · `github-actions` (`callstackincubator/agent-skills`, `.agents/skills/github-actions/`) · `ios-simulator` (`dpearson2699/swift-ios-skills`, `.agents/skills/ios-simulator/`) · `maestro-mobile-testing` (`tovimx/maestro-mobile-testing-skill`, `.agents/skills/maestro-mobile-testing/`) · `sentry-sdk-setup` (`getsentry/sentry-for-ai`, `.agents/skills/sentry-sdk-setup/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch** (no database; the only stored state is one local record per build kind):

| Record | Where | Fields |
|---|---|---|
| Build record | `.expo/devbuild/<kind>.json` (gitignored, since `.expo/` is) | `kind`: `dev` or `e2e` (required) · `appId`: string (required) · `configuration`: `Debug` or `Release` (required) · `builtAt`: ISO time (required) · `fingerprint`: the full `Fingerprint` object from `expo/fingerprint`, as JSON (`hash` plus `sources`, required, so a later diff can name what changed) · `js`: e2e only, `{ hash, files }` where `files` maps each JS input path to its SHA1 (required for e2e, null for dev) |
| Identity marker | `ios/.blitz-identity` (inside the generated, gitignored `ios/`) | the kind (`dev` or `e2e`) the current `ios/` was prebuilt for |
| Build lock | `.expo/devbuild/.lock` | the PID of the running build; removed when it ends, ignored when that PID is gone |

One record per kind; a new build of that kind overwrites it. No record means `none yet`.

**State transitions** (per build kind): `none yet` → `fresh` (build succeeds) → `stale (native)` or `stale (JS)` (today's inputs differ) → `fresh` (rebuild). A failed build leaves the old record untouched. The dev kind never goes `stale (JS)`: it loads JS from Metro.

**Build identities**:

| Kind | Command | Variant | Configuration | ID | Name | Scheme |
|---|---|---|---|---|---|---|
| dev client | `pnpm build:ios:dev` | development | Debug | `com.blitzdeck.game.dev` | Blitz Deck (Dev) | `blitzdeck-dev` |
| e2e | `pnpm build:ios:e2e` | development (with `E2E_BUILD=1`) | Release | `com.blitzdeck.game.dev.e2e` | Blitz Deck (E2E) | `blitzdeck-e2e` |
| preview | EAS `preview` profile | preview | Release | `com.blitzdeck.game.preview` | Blitz Deck (Preview) | `blitzdeck-preview` |
| production | `pnpm release` (EAS `production`) | production | Release | `com.blitzdeck.game` | Blitz Deck | `blitzdeck` |

`E2E_BUILD=1` changes the ID, name and scheme, and sets `extra.e2eBuild: true`. The variant stays `development`, so dev tools, deep links and every screen the flows rely on match the dev client. What really differs, because it's a Release build: `__DEV__` is false (no dev warnings or React dev checks, faster JS), and `sentryEnabled` in `src/services/sentry.ts` would turn on, so it gains `&& !extra.e2eBuild` and Sentry stays off in e2e.

**Command surface** (scripts in `package.json`, logic in `scripts/`, plain Node with no new dependency):

| Command | Inputs | Output | Key failures |
|---|---|---|---|
| `pnpm setup:check` | none | one line per tool: ok or missing with an install hint | exits 1 listing every missing tool |
| `pnpm build:ios:dev` | `SIM_DEVICE` (opt) | prints the chosen simulator; dev client installed (Metro starts as usual for Debug); `dev` record written | another build running (lock held): exit 1 · build failure: exit 1, record untouched |
| `pnpm build:ios:e2e` | `SIM_DEVICE` (opt) | prints the chosen simulator; e2e build installed with `--no-bundler`; `e2e` record written | same |
| `pnpm devbuild:status` | none | one line per kind: `dev: fresh` · `e2e: stale (native): <source type> <path>, ... → pnpm build:ios:e2e` · `e2e: stale (JS): <paths> → pnpm build:ios:e2e` · `dev: none yet → pnpm build:ios:dev` | never fails; exit 0 |
| `pnpm e2e:ios` | flow names (opt), `SIM_DEVICE` (opt) | per flow pass, fail or timeout, output folder path | unknown flow name, missing or stale build: exit 1, nothing run · any flow failed or timed out: exit 1 |
| `pnpm release` (Stage 5) | `--platform ios\|android\|all` (opt, default the platforms switched on) | runs `eas build --profile production --platform <p> --non-interactive --auto-submit`; prints the EAS build URL(s) | dirty tree, not `main`, behind `origin/main` after `git fetch`, checks or tests red: exit 1 before any build |
| `pnpm update:prod "<message>"` (Stage 6) | message (req) | runs `eas update --channel production --message "<message>" --non-interactive`; prints the update group id | missing message, or the same tree and branch guards as `pnpm release`: exit 1 |
| GitHub Actions `ci.yml` | `pull_request` (any branch) and `push` to `main` | green or red run | any step red; 20 minute timeout |

**Value sourcing**:

| Action | Value | Source |
|---|---|---|
| any build | app ID, name, scheme | `VARIANTS` in `app.config.ts`, keyed by `APP_VARIANT`, plus the `E2E_BUILD` flag for the e2e identity |
| local builds | variant | the script sets `APP_VARIANT=development` |
| local builds | no source map upload | the script sets `SENTRY_DISABLE_AUTO_UPLOAD=true` and deletes `SENTRY_AUTH_TOKEN` from the child process env |
| local builds | Sentry off in e2e | `extra.e2eBuild` (from `E2E_BUILD`) read by `sentryEnabled` |
| build record | `fingerprint` | `createFingerprintAsync(projectRoot, { platforms: ['ios'] })` from `expo/fingerprint`, right after the build succeeds, with exactly the build's env: `APP_VARIANT=development`, `E2E_BUILD` set for e2e only, and `EXPO_PUBLIC_SENTRY_DSN`, `SENTRY_ORG`, `SENTRY_PROJECT` unset (they change the app config output) |
| build record | `js` (e2e) | SHA1 of every git tracked file under `src/` and `assets/`, plus `app.config.ts`, `package.json`, `pnpm-lock.yaml`, `babel.config.js` and `metro.config.js` if present, read from the working tree (so uncommitted edits count); `hash` is the SHA1 of the sorted path and hash list |
| `devbuild:status`, `e2e:ios` | stale or fresh, changed sources or paths | today's fingerprint (same call, same env per kind) diffed with `diffFingerprints`; today's JS hashes diffed file by file (native staleness is reported first) |
| builds, `e2e:ios` | target simulator UDID | one shared helper over `xcrun simctl list devices available --json`: `SIM_DEVICE` (name or UDID) if set, else the first booted iPhone, else the first available iPhone on the newest installed iOS runtime. If it isn't booted, `simctl boot` then `simctl bootstatus <udid> -b`. The UDID goes to `expo run:ios --device <udid>` and `maestro --device <udid>` |
| `e2e:ios` | flow list | top level `e2e/*.yaml`, sorted by name, minus flows whose `tags` include `device-only`; `e2e/subflows/` never run directly |
| `e2e:ios` | app ID and scheme per flow | the `e2e` record's `appId` and the scheme `blitzdeck-e2e`, passed as `-e APP_ID=... -e APP_SCHEME=...` (Maestro passes them into subflows too) |
| `e2e:ios` | per flow limit | 10 minutes; the runner kills the Maestro process and marks the flow `timeout` |
| flows | deep link URLs | `${MATCH_URL \|\| (APP_SCHEME \|\| 'blitzdeck-dev') + '://...'}` in each flow that uses `openLink` (chains, bomb, clock, match, powers, slam), followed by `runFlow: subflows/open-link-prompt.yaml`, which taps "Open" only if the iOS prompt shows (`optional: true`) |
| `e2e:ios` | output folder | `.maestro-out/<run time>/<flow>/` (gitignored), from Maestro's `--test-output-dir` |
| `setup:check` | required Xcode | 26.4, the SDK 58 floor (from AGENTS.md and the dev machine notes), read from `xcodebuild -version` with `xcode-select -p` pointing at it |
| `setup:check` | required Maestro | the first release with `--test-output-dir`, confirmed from Maestro's changelog when building and written as a constant in the script |
| `setup:check`, CI | Node and pnpm versions | `.nvmrc` = `24` (major only, so patch releases pass) and `packageManager` = `pnpm@12.5.1` in `package.json` |
| CI | runner and setup | `ubuntu-latest`; `pnpm/action-setup` (reads `packageManager`); `actions/setup-node` with `node-version-file: .nvmrc` and `cache: pnpm`; env `CI=1` and `EXPO_NO_TELEMETRY=1`; `concurrency` group per ref with `cancel-in-progress: true`; `timeout-minutes: 20` |
| `pnpm release` | user facing version | `version` in `app.config.ts`, bumped by hand |
| `pnpm release` | build number | EAS remote version source with `autoIncrement` (already in `eas.json`) |
| `pnpm release` | Sentry token | EAS environment variable `SENTRY_AUTH_TOKEN` (secret visibility) in `preview` and `production` |
| `pnpm release` | Sentry release name | the Sentry Expo plugin's default (app ID, version and build number) |
| `pnpm update:prod` | runtime version | `runtimeVersion: { policy: 'fingerprint' }` in `app.config.ts` |

**Key invariants**:
- A local build runs a clean iOS prebuild (`npx expo prebuild --platform ios --clean`) when `ios/` is missing or its identity marker names the other kind, and a normal (incremental) prebuild otherwise, then writes the marker. Never edit `ios/` or `android/` by hand.
- Only one local build runs at a time (the lock).
- A build record is written only after a build succeeds, and always from the env that build used.
- The scripts' testable helpers (records, fingerprint and JS diff, simulator choice, flow list, summary) are CommonJS `.js` in `scripts/lib/`, tested by Jest in `scripts/__tests__/`; `scripts/` stays inside lint and Prettier, so `pnpm check` stays at zero warnings.
- `e2e:ios` never runs a flow against a missing or stale build.
- No secret is ever written to the repo or the Mac's disk by these scripts. Local builds need none; CI uses none.
- `pnpm release` and `pnpm update:prod` only ship from a clean `main` that is level with `origin/main`.
- An OTA update only targets builds with the same fingerprint (the runtime version policy enforces it).
- The flows' default fallbacks (`com.blitzdeck.game.dev`, `blitzdeck-dev`) keep a bare `maestro test e2e/<flow>.yaml` working against the dev client.

**Security model**: Only you build or release. Store signing credentials are EAS managed (never on disk or in git). `SENTRY_AUTH_TOKEN` and the later App Store Connect API key live only as EAS secrets. Sentry DSNs stay public in `app.config.ts` (they only say where to send events). The CI workflow gets read only repository permissions and no secrets. No personal data is involved.

**Configuration required**:
- `E2E_BUILD`: `1` gives the development variant the e2e identity. Set only by `pnpm build:ios:e2e`.
- `SIM_DEVICE` (optional): pins the target simulator by name or UDID.
- `SENTRY_DISABLE_AUTO_UPLOAD=true`: set by the local build scripts.
- `SENTRY_AUTH_TOKEN` (Stage 5): EAS environment variable, secret visibility, in `preview` and `production`.
- App Store Connect API key (Stage 5): stored in EAS for `eas submit`, created after joining the Apple Developer Program.
- Prerequisites per stage: Stage 5 needs the Apple Developer Program ($99 a year); Stage 7 needs a Google Play developer account ($25 once) and an Android device for the perf gate.

**Critical test scenarios**:
- Happy path: on the new Mac, `pnpm setup:check` passes, `pnpm build:ios:e2e` installs the e2e build, `pnpm e2e:ios match` passes, verifies **AC-2**, **AC-4**, **AC-8**, **AC-9**.
- Stale build: add a native package (or touch `modules/other-audio`), then `pnpm e2e:ios` refuses with `stale (native)` and names the change; edit a file in `src/`, and it refuses with `stale (JS)`, verifies **AC-6**, **AC-7**.
- E2e stays silent: run a flow on the e2e build; no new event appears in the dev Sentry project, verifies **AC-4**.
- Two builds side by side: build dev, then e2e; both icons stay on the simulator and each opens its own scheme, verifies **AC-3**, **AC-4**.
- Failing flow: break one flow on purpose; the rest still run, the summary marks it failed, exit code is non zero, verifies **AC-8**.
- No token: with `SENTRY_AUTH_TOKEN` exported in the shell, both local builds still succeed and their logs show the upload skipped, verifies **AC-5**.
- CI: a pull request with a lint error goes red; a clean one goes green with the arena suites in the log, verifies **AC-10**.
- Release guard: `pnpm release` on a dirty tree or a feature branch exits before any EAS call, verifies **AC-12**.

## Build plan

Skateboard: each milestone leaves something usable. Milestones 1 to 4 are free and run now; 5 to 7 wait for their account or device.

1. **Identity and the new Mac** (satisfies **AC-1**, **AC-2**)
   1. Set `BASE_ID` to `com.blitzdeck.game`; replace every `com.example.blitzdeck` outside the history folders (flows, subflows, tests, `e2e/README.md`, comments). Add the `E2E_BUILD` identity and `extra.e2eBuild` to `app.config.ts`, and `&& !extra.e2eBuild` to `sentryEnabled`, satisfies **AC-1**, **AC-4**
   2. Add `.nvmrc` (`24`) and `packageManager` (`pnpm@12.5.1`); add `.maestro-out/` to `.gitignore`, satisfies **AC-2**, **AC-8**
   3. `scripts/setup-check.js` and `pnpm setup:check` (Xcode, `xcode-select`, first launch, runtime, CocoaPods if needed, Node, pnpm, Maestro minimum, Java); run it on the new Mac and install what it names, satisfies **AC-2**
2. **Local simulator builds and freshness** (satisfies **AC-3** to **AC-6**)
   1. `scripts/lib/`: the shared helpers (simulator choice and boot, build lock, identity marker, fingerprint with the pinned env, JS hash, record read and write, both diffs), with Jest tests in `scripts/__tests__/` (a `simctl` JSON sample, two fingerprints, two JS hash sets), satisfies **AC-4**, **AC-6**
   2. `scripts/ios-build.js <dev|e2e>`: lock, choose and boot the simulator, prebuild per the marker rule, `npx expo run:ios --device <udid>` (Debug, or `--configuration Release --no-bundler` for e2e) with `APP_VARIANT=development`, `SENTRY_DISABLE_AUTO_UPLOAD=true`, `SENTRY_AUTH_TOKEN` removed and `E2E_BUILD` for e2e, then write the record, satisfies **AC-3**, **AC-4**, **AC-5**, **AC-6**
   3. `scripts/devbuild-status.js` and `pnpm devbuild:status` in the fixed line format, satisfies **AC-6**
3. **E2e runner and smoke run** (satisfies **AC-7** to **AC-9**)
   1. Swap the hardcoded `blitzdeck-dev://` in the six `openLink` flows for the `APP_SCHEME` fallback, add `subflows/open-link-prompt.yaml` after each `openLink`, tag any flow that can't pass on a simulator `device-only`, and add a Jest check that every flow's `appId` is the `APP_ID` fallback, satisfies **AC-8**
   2. `scripts/e2e-ios.js` and `pnpm e2e:ios`: name check, freshness gate, flow list, each flow with `--device <udid> -e APP_ID -e APP_SCHEME --test-output-dir`, the 10 minute limit, summary and exit code; Jest tests for the flow list, the tag filter and the summary, satisfies **AC-7**, **AC-8**
   3. On the new Mac: `pnpm build:ios:e2e`, then `pnpm e2e:ios match`; record the run in `verify.md`, satisfies **AC-9**
4. **CI** (satisfies **AC-10**)
   1. `.github/workflows/ci.yml` per the CI row of Value sourcing: `pull_request` and push to `main`, `permissions: contents: read`, concurrency with cancel, 20 minute timeout, pnpm and Node from the pins with the pnpm cache, frozen lockfile install, `pnpm check`, `pnpm test`, satisfies **AC-10**
   2. Open a pull request with it and confirm a green run with the arena suites in the log, satisfies **AC-10**
5. **Store builds** (waits on the Apple Developer account; satisfies **AC-11** to **AC-13**)
   1. Join, let EAS create the credentials, add `SENTRY_AUTH_TOKEN` to EAS `preview` and `production`, store the App Store Connect API key in EAS, fill `submit.production.ios` in `eas.json`, satisfies **AC-12**
   2. `scripts/release.js` and `pnpm release` with the guards, checks, build and submit; first TestFlight build, satisfies **AC-11**, **AC-12**
   3. Register the iPhone 11 and install an EAS `development` build on it, satisfies **AC-13**
6. **Over the air updates** (at launch; satisfies **AC-14**)
   1. `npx expo install expo-updates`, the `fingerprint` runtime policy, `production` channel on the profile, then a new production build (updates only reach builds made after this), satisfies **AC-14**
   2. `pnpm update:prod` with the same guards as `pnpm release`; publish one no op update and confirm it reaches the build, satisfies **AC-14**
7. **Android** (with a device or the Play account; satisfies **AC-15**)
   1. Play account, `submit.production.android` to the internal track, `--platform` handling in `pnpm release`, satisfies **AC-15**
   2. The 60fps stress scene and render spike on a ~2021 mid range Android in a preview build, then the first Android submission, satisfies **AC-15**

## Consequences

**Positive**:
- Ten features can close their owed Maestro and dev build checks with one command each, for free.
- Stale builds can no longer produce false passes, because the runner refuses them.
- Main is checked in the cloud on every change, including the bot balance arena.
- The release path is designed now, so joining the Apple program near launch means configuring, not designing.

**Negative / tradeoffs**:
- Everything local depends on one Mac. If it's unavailable, only the EAS cloud `development-simulator` profile remains as a fallback (and it doesn't make the e2e identity).
- Switching between dev and e2e builds forces a clean prebuild and a full native compile with `pod install` (likely 10 minutes or more on each switch). Builds of the same kind stay incremental.
- The e2e build is Release, so it doesn't behave exactly like the dev client (`__DEV__` is off); a bug that only shows with dev checks on won't appear in e2e runs.
- A free private GitHub repo can't enforce required status checks, so a red CI run warns but doesn't block a merge. Watch the run before merging.
- Owed on device perf runs stay owed until the paid Apple account exists (your call), so features #9 to #13 and #16 can't fully close before then.
- No Android coverage at all until Stage 7. Android only bugs will surface late.
- Testers and OTA come only at launch, so a bad release before then means a full new store build.
- GitHub Actions minutes on a private repo are capped (2,000 a month on the free plan); the arena suites make each run a few minutes.

**Neutral**:
- Six flows change their deep link default to read `APP_SCHEME`; a bare `maestro test` still targets the dev client.
- The app ID change wipes any simulator test data saved under the old ID (nothing is published yet).
- `docs/.agent-cache/` stays untracked working cache.

## Follow-up

- [ ] `/sync`: add the four new skills to `AGENTS.md` `## Agent skills`: `eas-app-stores` (`expo/skills`), `github-actions` (`callstackincubator/agent-skills`, community), `ios-simulator` (`dpearson2699/swift-ios-skills`, community), `maestro-mobile-testing` (`tovimx/maestro-mobile-testing-skill`, community). Add GitHub MCP and ios-simulator-mcp to the `MCP servers:` line once you connect them (`github/github-mcp-server`; `joshuayoes/ios-simulator-mcp`, v1.3.3 or later). Add to `Declined:` the ones not picked: `wshobson/agents` github-actions-templates, `akin-ozer/cc-devops-skills` github-actions-validator, `expo/skills` expo-deployment, `rorkai/app-store-connect-cli-skills`, `khadinakbarlabs` eas-submit skills, `fetcher-sh` google-play, `expo/skills` eas-simulator, `raphaelbarbosaqwerty/maestro-dev-skills`, and the `simctl-mcp-server` and `asc-mcp` servers.
- [ ] `/sync`: add the new commands (`setup:check`, `build:ios:dev`, `build:ios:e2e`, `devbuild:status`, `e2e:ios`) to `AGENTS.md` Commands, and note that `pnpm android` and `pnpm ios` stay but the build scripts are the supported path.
- [ ] Spec 0001: its Follow-up "#20 Build & release: final app ID, EAS channels, versioning" is settled here; tick it when Stage 1 ships. Its App ID row now reads `com.blitzdeck.game`.
- [ ] Spec 0004: `e2e/match.yaml`'s first run is AC-9 here; tick its handoff when it passes.
- [ ] After AC-9, each of #5 and #7 to #16 runs its own `/check verify` with `pnpm e2e:ios <flow>` to close its owed Maestro and dev build steps.
- [ ] Before the first store build: confirm `com.blitzdeck.game` is free in App Store Connect and Play Console when registering it; if it's taken, pick the next name before anything ships.
- [ ] Stage 5 changes the scope's done line in practice: "testers" means you on TestFlight until a tester stage is decided.
- [ ] Owed with the paid account (AC-13): the on device perf runs of specs 0008 to 0012 and 0015 (Deep Tide), moved off Expo Go.
- [ ] #19 Store listing and legal needs the final app ID from Stage 1 and the accounts from Stages 5 and 7.
