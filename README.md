# Blitz Deck

A fast, neon arcade card game for iOS and Android. Stack and architecture: [spec 0001](docs/specs/0001-stack-architecture/index.md). Plan: [scope](docs/scope/scope.md).

## Run it

You need Node 22.13+ and pnpm. Native modules (Skia, Sentry, later MMKV) mean Expo Go is not enough: you run a **development build**.

```bash
pnpm install
pnpm start                 # Metro for the dev client
pnpm typecheck             # tsc --noEmit (strict + noUncheckedIndexedAccess)
pnpm doctor                # expo-doctor
```

Getting a dev build onto a device:

```bash
npx eas-cli@latest build --profile development --platform android   # APK for a device or emulator
npx eas-cli@latest build --profile development --platform ios       # iPhone (needs an Apple Developer account)
npx eas-cli@latest build --profile development-simulator --platform ios  # iOS Simulator 16.4+
```

Local builds (`pnpm android`, `pnpm ios`) also work on a machine with Android Studio, or with Xcode 26.4+ for iOS.

### On an older Mac (no Xcode 26)

SDK 58 needs Xcode 26.4+ and an iOS 16.4+ simulator, so a Mac stuck on macOS 12 / Xcode 14 can't build or simulate iOS locally. You can still do everything in the cloud:

1. `npx eas-cli@latest login`, then `npx eas-cli@latest init` (links the project, adds `extra.eas.projectId`).
2. Build in the cloud: `npx eas-cli@latest build --profile development-simulator --platform ios` and `--profile development --platform android`.
3. Run on Expo's hosted simulators (billed per minute, viewed in the browser), loading Metro from your Mac through a tunnel: `EXPO_UNSTABLE_TUNNEL_V2=1 pnpm start --tunnel`.
4. For the 60fps spike and Sentry checks, install a **preview** APK on a real Android phone. A cloud simulator can't measure frame pacing.

## Variants

`APP_VARIANT` (set per profile in `eas.json`) picks the app name and ID, so all three install side by side:

| Variant | App ID | Sentry key (project `webapprich/blitz-deck`) |
|---|---|---|
| development | `com.example.blitzdeck.dev` | Default key (silent while running from Metro) |
| preview | `com.example.blitzdeck.preview` | Preview key |
| production | `com.example.blitzdeck` | Production key |

The app ID is a placeholder until feature #20. DSNs are public and live in `app.config.ts` (`EXPO_PUBLIC_SENTRY_DSN` overrides them). Source map upload needs `SENTRY_AUTH_TOKEN` as a **sensitive** EAS environment variable for `preview` and `production`. Never commit the token.

## Scaffold notes (2026-12-02)

Resolved versions (the authority from here on, per spec 0001):

| Package | Version |
|---|---|
| expo | 58.1.0 |
| react-native | 0.88.1 |
| react | 19.3.0 |
| react-native-reanimated | 4.7.1 |
| react-native-worklets | 0.13.0 |
| @shopify/react-native-skia | 2.14.0 |
| react-native-gesture-handler | 3.3.0 (hook API: `usePanGesture`, `GestureDetector`) |
| expo-router | 58.0.33 |
| @sentry/react-native | 8.28.1 |
| expo-dev-client | 58.0.22 |
| typescript | 6.0.3 |

SDK 58 floors: iOS 16.4+, Xcode 26.4+, Android 7+ (we raise Android to API 26). pnpm settings live in `pnpm-workspace.yaml` (`nodeLinker: hoisted`, and `@sentry/cli` is the only package allowed to run an install script).

Installed just in time by later features: Zustand + MMKV, expo-haptics, expo-keep-awake, Jest/fast-check, Maestro.
