# Verify: Sound, music & haptics · spec 0012 · updated 2026-12-05
_Steps derived from spec 0012 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones. Later slices (SFX in the match, Music, Proof) append their steps here._

## Foundations (slice 1)

### Commands
- [ ] `npx jest src/stores/__tests__/settingsStore.test.ts` → 8 pass: all on by default, saved under `prefs.audio` with version 1, survives a restart, a missing or broken field defaults, an older version migrates, memory fallback without an error when MMKV is missing → AC-1
- [ ] `npx jest src/services/__tests__/haptics.test.ts` → 20 pass: the seven iOS and Android mappings, a weaker or equal haptic within 60 ms dropped, a stronger one fires at once, haptics off is a no-op → AC-6
- [ ] `npx jest src/services/audio/__tests__/backends.test.ts` → both backends pass the same contract; Web Audio sets an `ambient` session with `mixWithOthers` before the context, caps voices at 16; expo-audio sets `playsInSilentMode: false` with `mixWithOthers`, pools 3 players for `card.play` and `card.draw`, turns pitch correction off → AC-11, AC-16
- [ ] `npx jest src/services/audio/__tests__/audioService.test.ts` → Web Audio outside Expo Go, expo-audio in Expo Go (Web Audio never loaded), fall through on a start or load failure, `none` after both fail with every cue a no-op, one breadcrumb per failure and one `audio.unavailable` warning a session, a bad decode silences only that cue, sound off stops voices and the fuse loop, music off does not gate cues → AC-1, AC-15, AC-16
- [ ] `npx jest src/services/audio/__tests__/credits.test.ts` → 38 SFX files (37 match cues plus `tutorial.step`, spec 0013), every file credited, every credit on disk, every license CC0, each mono 44.1 kHz 16 bit within its length cap → AC-18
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

## Music and the audio lifecycle (slice 3)

### Commands
- [ ] `npx jest src/services/audio/__tests__/music.test.ts` → passes: scenes load the menu loop then the match loop, crossfade over `CROSSFADE_MS`, the match loop fades at `matchOver` and comes back for the next match or on Home; music off fades out and on brings the scene loop back → AC-1, AC-9 (Value sourcing: scene from screen focus, music held by `musicOn`)
- [ ] same file, other audio: no loop while another app plays; checked again before a loop starts and on return to the foreground → AC-10 (Value sourcing: music held by `isOtherAudioPlaying`)
- [ ] same file, ducking: the bus drops to `MUSIC_BUS_GAIN × DUCK_GAIN`, holds, then recovers; an overlapping duck extends the hold; no duck with no loop or on expo-audio → AC-12 (Value sourcing: music gain)
- [ ] same file, reader: the bus is times `READER_MUSIC_GAIN` while a screen reader is on, live → AC-13 (Value sourcing: reader)
- [ ] same file, lifecycle: suspend in the background and on an interruption, resume after; idle with no music and no match suspends after `IDLE_SUSPEND_MS` and the next cue wakes it → AC-14
- [ ] `npx jest src/services/audio/__tests__/backends.test.ts src/match/feedback/__tests__/director.test.ts src/services/__tests__/screenReader.test.ts src/services/audio/__tests__/credits.test.ts` → passes: both backends honor the music contract, iOS interruptions reach the listener, the director ends and restarts match music, the reader change fans out, both music files are credited AAC → AC-9, AC-12 to AC-14, AC-18

### UI / manual (iPhone; ducking and the module need the dev build)
- [ ] Home → the menu loop plays; start a match → it crossfades to the match loop; win or lose → the loop fades and the stinger plays; Rematch → the loop returns; Home → the menu loop returns → AC-9
- [ ] Listen through a full loop of each track → no click or gap at the seam (dev build) → AC-9
- [ ] Play Apple Music, open the app → no game music, SFX still play; stop it, background and return → the scene loop starts → AC-10
- [ ] A big moment (BLITZ!, slam, chain stinger) → the music dips, holds, recovers; two close together dip once (dev build) → AC-12
- [ ] VoiceOver on → the music drops at once; off → it returns → AC-13
- [ ] Background mid match → silence; return → it resumes; a phone call pauses it and it resumes after → AC-14
- [ ] Music off, wait 3 s on Home, tap a button → the tap sounds with no lag → AC-14

## Proof (slice 4)

### Commands
- [ ] `maestro check-syntax e2e/audio.yaml` → 0 errors → AC-21
- [ ] `pnpm check` → lint, Prettier and typecheck pass

### UI / manual (iPhone, Expo Go: `pnpm start:go:perf`)
- [x] Wait about a second on Home after the splash (SFX decode), open setup (match loop decode), then play a 4 seat Blitz match with sound, music and haptics on, with at least one 4 card chain and one blast → `JankMonitor` under 1% janky frames → AC-20 (Expo Go part)
- [x] **Playtest**: play matches with everything on → cues land on the motion, chains rise in pitch, bots sit behind your moves, big moments hit, haptic levels feel distinct, the silent switch mutes, your own music keeps playing with the menu loop silent → AC-22 (Expo Go part; ducking is skipped in Go). You said both iPhone checks "seem to check out" on 2026-12-05

### Owed to a dev build (new MacBook)
- [ ] EAS dev build (held 2026-12-05: the simulator build was not started, to keep the free quota; the Swift module compile is still unproven)
- [ ] Same perf run on the Web Audio backend → under 1% janky frames → AC-20 (dev build part)
- [ ] `maestro test e2e/audio.yaml` → backend reads `webaudio`, music off survives a relaunch, sound and haptics still on → AC-1, AC-16, AC-21
- [ ] Playtest again → ducking audible, pitch steps, the other audio module holds the menu loop while Apple Music plays → AC-10, AC-12, AC-22 (dev build part)

## Acceptance-criteria coverage
- AC-1 … settingsStore test, audioService test, manual sound/haptics/music steps · AC-6 … haptics test, cue buttons on the iPhone · AC-11 … backends test, introspect, silent switch and other music steps · AC-15 … audioService test · AC-16 … backends and audioService tests, `audio-backend` on the iPhone · AC-18 … credits test, cue buttons by ear (shortlist sign off closes with slice 2) · AC-19 … gallery test
- AC-2 … cueMap test · AC-3 … cueMap and director tests, on the beat and pause steps · AC-4 … cueMap test, chain step · AC-5 … cueMap and director tests, bot steps · AC-7 … countdowns and director tests, clock and bomb steps · AC-8 … cueMap and director tests, bomb, pause and sound steps · AC-17 … pressCue test, Home steps · AC-18 … by ear sign off
- AC-9 … music test, scene and seam steps · AC-10 … music test, Apple Music step · AC-12 … music and backends tests, big moment step · AC-13 … music and screenReader tests, VoiceOver step · AC-14 … music and backends tests, background, call and idle steps
- AC-20 … Expo Go perf run, dev build perf run · AC-21 … `e2e/audio.yaml` (syntax now, run on a dev build) · AC-22 … Expo Go playtest, dev build playtest
