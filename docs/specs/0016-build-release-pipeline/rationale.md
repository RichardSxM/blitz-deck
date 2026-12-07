# 0016. Build and release pipeline: rationale

## Context

Ten features (#5, #7 to #16) are built but can't close: their last checks need a dev build (Maestro flows, restart persistence, the native audio module), a simulator, or a real device. Until now the only machine was a 2015 Mac that can't build Expo SDK 58 (Xcode 26.4 or newer is required), and the Expo account is on the free plan, with cloud simulators unavailable. A new Apple silicon Mac has now arrived.

Money is tight. There's no Apple Developer Program membership ($99 a year), so nothing can be installed on the iPhone 11 as a build, and there's no TestFlight or App Store. There's no Google Play account ($25 once) and no Android phone. You chose to join both programs only near launch, and to skip Android until then. There are no outside testers before launch.

The scaffold (spec 0001) already set the base: EAS Build profiles for development, development simulator, preview and production, three app variants with a placeholder ID (`com.example.blitzdeck`), remote build numbers, and the Sentry plugin. `expo-updates` isn't installed, and the repo has no CI; only a husky pre-commit hook runs the checks. The repo is private on GitHub.

The cost of not deciding: owed checks keep piling up behind features marked in progress, a stale simulator build (made Dec 3, native code changed since) invites false passes, and the release path would be designed in a hurry at launch.

## Options considered

### Option 1: EAS cloud for everything

Use EAS Build for every simulator build, EAS Workflows for CI and Maestro, and EAS Submit later.

**Pros**: one vendor, reproducible cloud builds, no local Xcode upkeep for builds.
**Cons**: the free plan's monthly build allowance and slow queue make iterating on e2e runs painful; Maestro jobs on EAS spend build credits; Xcode is needed on the Mac anyway to run the simulator and Maestro.

### Option 2: Local first, staged pipeline (chosen)

Local simulator builds on the new Mac (a dev client and a separate Release e2e build), a fingerprint based freshness gate, one local Maestro runner, GitHub Actions for checks, and store, OTA and Android stages that switch on with their accounts or devices.

**Pros**: free and unlimited now; fastest loop; matches the account timeline; each stage is usable alone.
**Cons**: tied to one Mac; Android and device perf stay uncovered until late; more scripts in the repo to maintain.

### Option 3: Design only the store pipeline now

Spec the TestFlight, Play and OTA path now and leave local proof tooling to each feature.

**Pros**: smallest spec; matches the scope's done line literally.
**Cons**: unlocks nothing until money is spent; each feature would reinvent how to build and run flows; the owed checks stay owed.

## Rationale

The force that matters most is that ten features are blocked on one missing capability, and the paid accounts are deliberately deferred. Option 2 is the only one that unblocks them now at no cost. Xcode must be on the new Mac anyway to run the simulator and Maestro, so local builds add no new dependency, and they keep the EAS free allowance for the store stages where cloud signing really matters.

A separate e2e identity (its own ID and scheme) costs one build flag and a one line change in six flows, and saves a multi minute rebuild every time you switch between daily dev work and an e2e run. A Release build with the JS inside makes flows launch straight into the app with no Metro, which is the reliable way to run Maestro against a dev variant.

The fingerprint gate exists because a stale build already happened (the Dec 3 build). Expo's fingerprint is the same hash the `fingerprint` runtime policy uses for OTA later, so one concept covers both rebuild decisions and update safety.

GitHub Actions instead of EAS Workflows for checks: the checks need no native build, and GitHub's free minutes don't compete with the EAS build allowance. A `pnpm release` script instead of a tag triggered workflow: it's visible, runs the same guards locally, and needs no extra YAML until there's a reason.

You chose to wait for the paid account for on device perf runs instead of signing a free 7 day build with a personal Apple ID. That keeps the setup simple, but it means the perf ACs of several features stay open until near launch.
