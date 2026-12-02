# Verify: Stack & architecture · spec 0001 · updated 2026-12-02
_Steps derived from spec 0001 "Scaffold must prove" (this decision spec has no AC IDs, so each step names the bullet it proves). `/check verify` runs these; `/test` locks the durable ones._

## Commands
- [x] `pnpm typecheck` → exits 0 under `strict` + `noUncheckedIndexedAccess` → typecheck bullet (passed 2026-12-02)
- [x] `pnpm doctor` → 20/20 checks pass (passed 2026-12-02)
- [x] `npx expo export --platform android` → Hermes bundle builds (Reanimated, worklets, Skia compile) (passed 2026-12-02)
- [x] `APP_VARIANT=<dev|preview|production> npx expo config` → three distinct app IDs and Sentry keys (passed 2026-12-02)
- [x] `npx expo prebuild --no-install` → Android `minSdkVersion=26`, iOS deployment target 16.4, iPhone only, portrait locked, Sentry Gradle hook present (passed 2026-12-02; generated folders removed after)
- [ ] `npx eas-cli@latest build --profile development-simulator --platform ios` → build finishes → iOS boot bullet
- [ ] `npx eas-cli@latest build --profile development --platform android` → APK builds → Android boot bullet
- [ ] `npx eas-cli@latest device:create` → register the iPhone 11 (needs a paid Apple Developer account)
- [ ] `npx eas-cli@latest build --profile preview --platform ios` → build finishes, Sentry source map upload step succeeds → Sentry bullet

## UI / manual (iPhone first, 2026-12-02)
_You have an iPhone 11 and no Android phone, so the device checks run on the iPhone for now. Android boot can still be proved on Expo's cloud emulator (no phone needed)._
_No Apple Developer account yet, so builds can't go onto the iPhone. Interim path: Expo Go from the App Store. Skia, Reanimated, worklets and Gesture Handler are inside Expo Go, so the spike runs there._
- [x] iPhone 11 + Expo Go: `pnpm start:go:perf` (Mac and phone on the same WiFi, or add `--tunnel`), scan the QR code with the Camera app → home renders → open render spike → particles visible → drag 30s → counter shows "% janky" under 1% → spike bullet (rough interim; Expo Go is not a release build) (passed 2026-12-02: particles and glow drawn, 60 fps, 0% janky. An earlier run did not count: the useTexture sprite came out blank in Expo Go, now drawn on a CPU surface)
- [ ] Launch the iOS dev build (Expo cloud simulator or the iPhone 11), connect to Metro (`EXPO_UNSTABLE_TUNNEL_V2=1 pnpm start --tunnel`) → "BLITZ DECK" home screen renders → iOS boot bullet
- [ ] Launch the Android dev build on Expo's cloud emulator → home screen renders → Android boot bullet
- [ ] Preview build on the iPhone 11 → open render spike → drag the card for 30s → glow tracks the card with no lag, ~300 particles drift and part around it → spike bullet (interim)
- [ ] During that drag, read the spike's on screen counter → "% janky" stays under 1% and fps near 60 → spike bullet (interim; the counter measures UI thread frames, a close stand in for real frame timing)
- [ ] Preview build on the iPhone 11 → home → "Send Sentry test error" → the event appears in Sentry `webapprich/blitz-deck`, environment `preview`, with a stack trace pointing at `src/services/sentry.ts` (not minified) → Sentry bullet
- [ ] Preview build → "Throw test crash" → crash appears in Sentry with a readable stack trace → Sentry bullet
- [ ] Production variant config → the dev tools block and `/dev/render-spike` are not reachable → spike stays out of production

## Deferred until an Android phone is available
- [ ] `npx eas-cli@latest build --profile preview --platform android` → APK builds
- [ ] Preview APK on the reference Android phone (Galaxy A52 class): `adb shell dumpsys gfxinfo com.example.blitzdeck.preview reset`, drag 30s, `adb shell dumpsys gfxinfo com.example.blitzdeck.preview` → "Janky frames" under 1% → spike bullet as the spec words it

## Acceptance-criteria coverage
- Boots on iOS: covered by the iOS build + iOS launch steps
- Boots on Android: covered by the Android build + Android launch steps
- Render spike < 1% jank: covered for now by the iPhone 11 steps (interim); fully covered only by the deferred Android steps
- Sentry readable trace: covered by the iOS preview build + two Sentry steps
- `tsc --noEmit` passes: covered (done)
