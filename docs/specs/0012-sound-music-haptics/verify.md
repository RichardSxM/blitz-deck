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

## SFX and haptics in the match (slice 2)

### Commands
- [ ] `npx jest src/match/feedback/__tests__/cueMap.test.ts` → passes: all 32 event types mapped, the 7 silent ones return nothing, and every Cue table row gives its sound, gain, haptic and ducks flag → AC-2, AC-5 (Value sourcing: you or a bot from the event's seat field, the power file from `powerId`, `slam.ready` from `slamTwin(batch.view)`, the stinger from `matchOver.result`)
- [ ] same file, chains: your 3 card chain gives `card.play` at 0, 90, 180 ms with rates 1, 2^(1/12), 2^(2/12), then `chain.3` with `heavy`; a bot's gives the same at 0.5 with no haptic; 15 links cap at rate 2; a compressed batch scales the link offsets → AC-3, AC-4, AC-5 (Value sourcing: link index, pitch, tier)
- [ ] same file, draws: `draw` sounds per card with one `light` for you; `penalty`, `bomb`, `power`, `timeout` sound once per seat per batch at bot gain; `blitzPenalty` is silent → AC-2 (Value sourcing: which draw sounds)
- [ ] same file, bomb: `bombLit` starts the fuse at the holder's gain, each `bombPassed` re-gains it from `to` (two passes in one batch give 1 then 0.5, never the final view), `bombExploded` and `matchOver` stop it → AC-8 (Value sourcing: fuse loop gain)
- [ ] `npx jest src/match/feedback/__tests__/countdowns.test.ts` → passes: clock ticks at 3, 2, 1 s left only on your turn, bomb ticks at 5 to 1 s only while you hold it; none on a null deadline, null clock, pause or match over; paused time does not count → AC-7 (Value sourcing: clock ticks, bomb ticks)
- [ ] `npx jest src/match/feedback/__tests__/director.test.ts` → passes: cues fire on their beat; a new generation and a pause both drop pending cues (never replayed after resume); a cue over 250 ms late is dropped; bot cues are detuned; the fuse stops on pause and restarts on resume and on sound back on; countdowns re-arm without repeating a second; "Too slow" plays `slam.thud` with `light` → AC-1, AC-3, AC-5, AC-7, AC-8 (Value sourcing: fire time, paused, generation, detune, `slam.thud` too slow)
- [ ] `npx jest src/ui/__tests__/pressCue.test.tsx` → passes: `Button` taps with `tick`, Play plays `ui.go` with `medium`, disabled and `cue="none"` are silent, a chip taps only when the selection changes → AC-17 (Value sourcing: UI cue fires)
- [ ] `pnpm check` → lint (no `match/` to `render/` import), Prettier and typecheck clean; `src/render/activeClock.ts` only re-exports `src/match/activeClock.ts` → AC-7

### UI / manual (iPhone, Expo Go: `pnpm start:go`)
- [ ] Play a 4 seat Blitz match → the deal, every card and every draw sounds as it lands on the table, not before or after → AC-3
- [ ] Chain 3 cards yourself → each card rises in pitch, the stinger lands on the last card with a heavy buzz; a bot's chain is quieter and gives no buzz → AC-4, AC-5
- [ ] Watch a bot play, block and draw → quieter than your own moves and slightly detuned; a bot's BLITZ!, slam or power is still full volume → AC-5
- [ ] Let your shot clock run down → a tick and a tap at 3, 2, 1, then the buzzer with a warning buzz → AC-7
- [ ] Hold the bomb → the fuse hisses loud while it is yours and quieter after you pass it; ticks at 5 to 1; the blast stops the fuse → AC-7, AC-8
- [ ] Pause mid chain, wait, resume → no stale cues play on resume; the fuse comes back if the bomb is still lit → AC-3, AC-8 (Value sourcing: paused)
- [ ] Sound off in the gallery mid match (or between matches) → silence and the fuse stops; sound back on with the bomb lit → the fuse returns → AC-1
- [ ] Home: tap Play → `ui.go` with a medium buzz; change a chip → `ui.tap` with a tick; tap the already lit chip → nothing → AC-17
- [x] **By ear sign off**: listen to every cue in a match and in the gallery, approve the 37 file shortlist or name the ones to swap → AC-18 (closes slice 2). Approved 2026-12-05: the in house synth set (`scripts/synth-sfx.py`) replaced the Kenney shortlist; you may retune cues later

## Acceptance-criteria coverage
- AC-1 … settingsStore test, audioService test, manual sound/haptics/music steps · AC-6 … haptics test, cue buttons on the iPhone · AC-11 … backends test, introspect, silent switch and other music steps · AC-15 … audioService test · AC-16 … backends and audioService tests, `audio-backend` on the iPhone · AC-18 … credits test, cue buttons by ear (shortlist sign off closes with slice 2) · AC-19 … gallery test
- AC-2 … cueMap test · AC-3 … cueMap and director tests, on the beat and pause steps · AC-4 … cueMap test, chain step · AC-5 … cueMap and director tests, bot steps · AC-7 … countdowns and director tests, clock and bomb steps · AC-8 … cueMap and director tests, bomb, pause and sound steps · AC-17 … pressCue test, Home steps · AC-18 … by ear sign off
- AC-9, AC-10, AC-12 to AC-14, AC-20 to AC-22 … later slices
