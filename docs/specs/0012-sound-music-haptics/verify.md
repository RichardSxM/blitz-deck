# Verify: Sound, music & haptics · spec 0012 · updated 2026-12-05
_Steps derived from spec 0012 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones. Later slices (SFX in the match, Music, Proof) append their steps here._

## Foundations (slice 1)

### Commands
- [ ] `npx jest src/stores/__tests__/settingsStore.test.ts` → 8 pass: all on by default, saved under `prefs.audio` with version 1, survives a restart, a missing or broken field defaults, an older version migrates, memory fallback without an error when MMKV is missing → AC-1
- [ ] `npx jest src/services/__tests__/haptics.test.ts` → 20 pass: the seven iOS and Android mappings, a weaker or equal haptic within 60 ms dropped, a stronger one fires at once, haptics off is a no-op → AC-6
- [ ] `npx jest src/services/audio/__tests__/backends.test.ts` → both backends pass the same contract; Web Audio sets an `ambient` session with `mixWithOthers` before the context, caps voices at 16; expo-audio sets `playsInSilentMode: false` with `mixWithOthers`, pools 3 players for `card.play` and `card.draw`, turns pitch correction off → AC-11, AC-16
- [ ] `npx jest src/services/audio/__tests__/audioService.test.ts` → Web Audio outside Expo Go, expo-audio in Expo Go (Web Audio never loaded), fall through on a start or load failure, `none` after both fail with every cue a no-op, one breadcrumb per failure and one `audio.unavailable` warning a session, a bad decode silences only that cue, sound off stops voices and the fuse loop, music off does not gate cues → AC-1, AC-15, AC-16
- [ ] `npx jest src/services/audio/__tests__/credits.test.ts` → 37 SFX files, every file credited, every credit on disk, every license CC0, each mono 44.1 kHz 16 bit within its length cap → AC-18
- [ ] `npx jest src/ui/gallery` → three switches (`audio-sound-toggle`, `audio-music-toggle`, `audio-haptics-toggle`, role `switch`), `audio-backend`, one `cue-<id>` button per cue firing its sound and haptic → AC-19
- [ ] `npx expo config --type introspect` → no `UIBackgroundModes`, no `NSMicrophoneUsageDescription`, no audio foreground service or new audio permissions → Security model
- [ ] `pnpm check` → lint, Prettier and typecheck pass

### UI / manual (iPhone, Expo Go: `pnpm start:go`)
- [ ] Design Gallery → Audio panel → `audio-backend` reads `expoaudio` → AC-16 (Value sourcing: backend from `executionEnvironment`)
- [ ] Tap every `cue-<id>` button → each one sounds; the ones with a haptic buzz, and the levels feel distinct → AC-6, AC-18
- [ ] Silent switch on, tap a cue → silence → AC-11
- [ ] Play music in another app, tap cues → their music keeps playing, never paused or ducked → AC-11
- [ ] Sound off, tap cues → silence, haptics still fire; haptics off → no buzz → AC-1 (Value sourcing: gates from `settingsStore`)
- [ ] Music off, reload the app in Expo Go → back to on, with no error (no MMKV in Go) → AC-1

### Owed to a dev build (new MacBook)
- [ ] EAS development build (one build after the Music slice adds `modules/other-audio`)
- [ ] Gallery `audio-backend` reads `webaudio`; switch music off, relaunch, still off → AC-1, AC-16 (and AC-21 once `e2e/audio.yaml` exists)

## Acceptance-criteria coverage
- AC-1 … settingsStore test, audioService test, manual sound/haptics/music steps · AC-6 … haptics test, cue buttons on the iPhone · AC-11 … backends test, introspect, silent switch and other music steps · AC-15 … audioService test · AC-16 … backends and audioService tests, `audio-backend` on the iPhone · AC-18 … credits test, cue buttons by ear (shortlist sign off closes with slice 2) · AC-19 … gallery test
- AC-2 to AC-5, AC-7 to AC-10, AC-12 to AC-14, AC-17, AC-20 to AC-22 … later slices
