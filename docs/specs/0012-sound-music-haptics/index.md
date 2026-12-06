# 0012. Sound, music and haptics: one cue map on the event stream, Web Audio with an Expo Go fallback, ambient audio that steps aside

**Date**: 2026-12-05
**Status**: In Progress

## Summary

This spec gives Blitz Deck its sound effects, two music loops (one for menus, one for matches) and haptics (phone vibration taps). One table maps every game event to a sound and a haptic, and a small scheduler fires each one on the exact beat its animation plays, so a card's thwack lands when the card lands. Audio plays through react-native-audio-api (Web Audio on the phone) in real builds, with a simpler expo-audio version inside Expo Go so you can hear it on your iPhone today. Audio respects the silent switch, never interrupts the player's own music, and three saved toggles (sound, music, haptics) control it all. Settings (#15) will show those toggles later.

## Requirements

**User stories**:
- As a player, I want every action to sound and feel punchy, so that the match feels alive and fast.
- As a player, I want my own moves to stand out from the bots', so that I can tell what I did by ear.
- As a player, I want big moments (chains, slams, BLITZ!, powers, the blast) to hit harder, so that they feel like big moments.
- As a player, I want the game to respect my silent switch and my own music, so that it never surprises or annoys me.
- As a player, I want to turn sound, music and haptics off on their own, so that I can play the way I like.
- As a screen reader user, I want the cues to keep playing and the music to stay out of the way of speech, so that I can still follow the game.

**Acceptance criteria**:
- **AC-1**: Prefs store. `src/stores/settingsStore.ts` is a Zustand store with `persist` holding `AudioPrefs { version: 1, soundOn, musicOn, hapticsOn }`, all `true` by default, saved under the MMKV key `prefs.audio` through `src/stores/persist.ts`. On a dev build the values survive an app restart. In Expo Go (no MMKV) the adapter falls back to memory without an error, so toggles work but reset on reload. A stored record with a missing field or an older `version` loads with defaults for the missing fields. Setters take effect at once: `soundOn` off stops every playing SFX voice (stingers included) and the fuse loop, and turning it back on restarts the fuse loop if `view.bomb` is lit; `musicOn` off fades the loops out over `MUSIC_TOGGLE_FADE_MS` (200) and gates only the loops; `hapticsOn` off makes every haptic call a no-op. `persist.ts` loads MMKV with a lazy `require` inside try/catch, so a missing native module never throws at import.
- **AC-2**: Cue map. `src/match/feedback/cueMap.ts` maps every `EngineEvent['type']` to its cues or to explicit silence, exactly as the Cue table below says. It is typed `Record<EngineEventType, (e, ctx: { view, events, index }) => Cue[]>` (`EngineEventType` from `@/engine`), so a new engine event fails the typecheck until someone maps it; silent types return `[]`. Countdown and UI cues are not events and sit outside the map. Unit tests cover every row.
- **AC-3**: On the beat. Each cue fires at the batch's publish time (`performance.now()` when the listener runs, as `Callouts.tsx` does) plus the summed `durations` of the events before it (the same offsets `calloutsFor` uses), plus `k × CHAIN_STAGGER_MS` for link `k` of a `cardsPlayed`. `immediate` batches use the same offsets. One scheduler in `src/match/feedback/director.ts` owns every timer, and it subscribes to the runner the same way `Callouts.tsx` does, so it sees the same batches (the `dealt` batch included). A batch with a new `generation` clears all pending cues. A pause (store `clock.pausedAtMs` goes non null, watched through a `matchStore.subscribe`) clears pending cues and countdowns; cleared cues are dropped for good, never replayed on resume. A cue that would fire more than `LATE_DROP_MS` (250) after its target time is dropped.
- **AC-4**: Chains rise. Link `k` (0 based) of any `cardsPlayed` plays `card.play` at playback rate `2^(min(k, 12) / 12)` (one semitone per link, capped at an octave). At the last link's beat the tier stinger plays: `chain.2`, `chain.3`, or `chain.4` for 4 or more. On your chains the haptic follows the tier (medium, heavy, success).
- **AC-5**: Bots sit back. A bot's routine cues (the table's "bot" column) play at `BOT_GAIN` (0.5, about −6 dB) with a random detune within ±`BOT_DETUNE_CENTS` (50) from `Math.random` (allowed outside `engine/` and `bots/`; detune needs no determinism). Big moments (bot BLITZ!, a bot slam, powers, the blast, chain 4+) play at full gain. Bots never trigger a haptic unless the event hits you (the table's haptic column).
- **AC-6**: Haptics. `src/services/haptics.ts` exposes `haptic(level)` for the levels `tick`, `light`, `medium`, `heavy`, `success`, `warning`, `error`. On iOS they map to `selectionAsync`, `impactAsync(Light | Medium | Heavy)` and `notificationAsync(Success | Warning | Error)`. On Android they map to `performAndroidHapticsAsync` with `Clock_Tick`, `Keyboard_Tap`, `Virtual_Key`, `Long_Press`, `Confirm`, `Reject`, `Reject`. Strength order is `tick < light < medium < success < warning < error < heavy`. A call within `HAPTIC_GAP_MS` (60) of the last fired call is dropped if it is weaker or equal, and fires at once if it is stronger. Nothing is buffered or delayed. With `hapticsOn` false, nothing fires.
- **AC-7**: Countdowns. On your turn, while `view.turn.deadline` is non null, `clock.tick` plus a `tick` haptic fires at each whole second in the last `CLOCK_URGENT_MS` (3000), that is at 3, 2 and 1 s left. While `view.bomb.holder === 0` and `explodesAt` is non null, `bomb.tick` plus a `tick` haptic fires at 5, 4, 3, 2 and 1 s left (`BOMB_DIGITS_MS`). Countdowns are driven by a `matchStore.subscribe` on `view.turn.deadline`, `view.current`, `view.bomb` and `clock.pausedAtMs`, not by batches (the settle that sets `explodesAt` may publish no batch). Each change re-arms them. Time left comes from `activeLeft(clock, performance.now(), deadline)`, after `src/render/activeClock.ts` moves to `src/match/activeClock.ts` (render re-exports it, so the lint rule that keeps `match/` from importing `render/` holds). Countdowns are cleared on pause, on a new generation, and when the deadline or the bomb goes away. They never fire on a null deadline or a null `clock` (before `start()`).
- **AC-8**: Fuse loop. `bomb.fuse` loops from the `bombLit` beat until `bombExploded`, `matchOver`, a new generation, a pause, or `soundOn` off. It plays at full gain while you hold the bomb and at `BOT_GAIN` otherwise. The holder comes from the event fields (`bombLit.holder`, then `bombPassed.to` at each pass beat), never from `batch.view`, which shows the state after the whole batch. Resume, and `soundOn` turning back on, restart it at the gain for `view.bomb.holder` if the bomb is still lit.
- **AC-9**: Music scenes. `music.menu` loops on Home, setup and character select. `music.match` loops on the match screen. A scene change crossfades over `CROSSFADE_MS` (800). At `matchOver` the match loop fades out over `MATCH_END_FADE_MS` (300) and `match.win` (`result.some(p => p.seat === 0 && p.place === 1)`, a shared first place counts) or `match.lose` plays. The stingers are SFX, so `soundOn` gates them, not `musicOn`. Leaving the match screen starts the menu loop. Loops play without an audible seam. With `musicOn` false no loop plays, and turning it on starts the current scene's loop.
- **AC-10**: Their music first (iOS). `src/services/otherAudio.ts` asks the local module `modules/other-audio` whether another app is playing audio. On iOS the module reads `AVAudioSession.sharedInstance().secondaryAudioShouldBeSilencedHint`. Android has no implementation in v1 and always answers no (its `isMusicActive` counts our own SFX; revisit under #20). The check runs at launch, on every return to the foreground, and before any loop starts. When the answer is yes, no loop starts (SFX still play). In Expo Go, where the module is missing (`requireOptionalNativeModule` returns null), the answer is always no.
- **AC-11**: Silent switch. With the Web Audio backend, `startAudio` sets the iOS session (through `AudioManager.setAudioSessionOptions`) before it creates the `AudioContext`. The session is `ambient` with `mixWithOthers`: the silent switch mutes all app audio, and the player's own music is never stopped or ducked by the app. With the expo-audio backend the same holds through `setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' })`. On Android the app requests no audio focus and plays on the media stream, so media volume controls it.
- **AC-12**: Ducking. When a big moment fires (`blitz.call`, `bomb.blast`, `slam.win` by any seat, `slam.thud` when you are slammed, any `power.*`, `chain.4`, `match.win`, `match.lose`), the music bus drops to `DUCK_GAIN` (0.4, about −8 dB) over `DUCK_ATTACK_MS` (30), holds for `DUCK_HOLD_MS` (600), and recovers over `DUCK_RELEASE_MS` (400). Overlapping ducks extend the hold rather than stacking. While no loop plays (music off, held, or none), a duck is a harmless no-op. The expo-audio backend skips ducking.
- **AC-13**: Screen reader. While a screen reader is on, the music bus is multiplied by `READER_MUSIC_GAIN` (0.3). The change applies live when the reader is switched on or off, through a new `onScreenReaderChange(fn)` in `src/services/screenReader.ts`: it keeps a listener set, fans out from `learn()`, and calls a new listener at once with the current value when the state is known. SFX and haptics are unchanged.
- **AC-14**: Lifecycle. When the app goes to the background: pending cues and countdowns are cleared, the fuse loop stops, music pauses, and the audio context suspends. When the app comes back: the context resumes, other audio is checked again (AC-10), and the scene loop resumes. iOS interruptions (a call, an alarm) suspend on `began` and resume on `ended` if the app is active. With no music playing and no match screen mounted, the context suspends after `IDLE_SUSPEND_MS` (3000) and resumes on the next cue.
- **AC-15**: Fails silent. If the audio engine fails to start, every cue is a no-op for the session. If one asset fails to decode, only that cue is silent. Haptics keep working either way. Each failure adds one Sentry breadcrumb through `addBreadcrumb` in `src/services/sentry.ts` (category `audio`, with the cue id or `engine`), and the session sends at most one `Sentry.captureMessage('audio.unavailable', 'warning')`. No audio error ever reaches the UI. A cue fired before its asset has loaded is dropped silently.
- **AC-16**: Two backends. `src/services/audio/` exposes one `AudioEngine` interface. `webAudio.ts` (react-native-audio-api) runs in dev and production builds. `expoAudio.ts` (expo-audio) runs in Expo Go. Backend pick: if `expo-constants` `executionEnvironment` is not `StoreClient`, try to load `webAudio.ts` with a lazy `require` inside try/catch; on Expo Go or any load or start failure, fall through to `expoAudio.ts`, and if that fails too, to `none`. react-native-audio-api is never imported at module top level. The Go backend plays every cue and loop, with a small player pool for rapid cues (`card.play`, `card.draw`: 3 players each, round robin). It applies pitch steps only if expo-audio can change the rate without pitch correction, and it skips ducking. Both backends pass the same contract tests against mocks.
- **AC-17**: UI cues. `Button` plays `ui.tap` with a `tick` haptic in its `onPress` (not `onPressIn`), and never while disabled. `ChoiceChips` plays it when a chip's selection changes, and tapping the already selected chip plays nothing. The Play button (`cue="go"`) plays `ui.go` with a `medium` haptic instead. No other control in the UI makes sound.
- **AC-18**: Assets and credits. `assets/sounds/sfx/` holds the 38 SFX files named in the Cue table (WAV, mono, 44.1 kHz, 16 bit; hits at most 1.0 s, stingers at most 2.5 s, `bomb.fuse` a seamless loop of at most 2 s; peaks at most −1 dBFS, loudness matched by ear). `assets/sounds/music/` holds `menu.m4a` and `match.m4a` (AAC, 128 kbps, stereo, 44.1 kHz, seamless loops of 30 to 45 s). `assets/sounds/CREDITS.md` lists every file with its source pack, author, license and URL, and every license is CC0. A Jest test fails if a file is missing from the credits, listed but missing, or not CC0. The engineer approves the shortlist by ear before the SFX slice is closed.
- **AC-19**: Dev panel. The design gallery (`src/app/dev/design-gallery.tsx`) gains an Audio section with the three toggles (testIDs `audio-sound-toggle`, `audio-music-toggle`, `audio-haptics-toggle`, role `switch`), the active backend's name (testID `audio-backend`: `webaudio`, `expoaudio` or `none`), and a "Play every cue" list (one button per cue, testID `cue-<id>`, role `button`, firing its sound and haptic). The production variant still redirects away from the gallery.
- **AC-20**: Smooth. On the iPhone 11 in `pnpm start:go:perf`, a 4 seat Blitz match with sound, music and haptics on, including at least one 4 card chain and one blast, shows under 1% janky frames on `JankMonitor`. No audio decode runs during a match: SFX decoding starts after the splash (under a second for about 1.5 MB), and the match loop is decoded when setup opens. Play is not gated on decoding, so a match started within that first second just drops cues that are not ready (AC-15). The perf run starts its match after loading finishes. The same check passes again on a dev build with the Web Audio backend.
- **AC-21**: Maestro. `e2e/audio.yaml` (dev build): open the gallery, read `audio-backend` as `webaudio`, switch music off, relaunch without clearing state, and find music still off.
- **AC-22**: Playtest. The engineer plays matches with everything on and confirms: cues land on the motion, chains rise in pitch, bots sit behind your own moves, big moments hit (ducking audible on a dev build), haptics feel distinct by level, the silent switch mutes, and the player's own music keeps playing with the menu loop silent.

## Decision

**Chosen option**: Option 1: react-native-audio-api as the engine with an expo-audio fallback for Expo Go, expo-haptics, and one cue map driven by the runner's event batches.

Everything the player hears or feels in a match comes from one pure table over engine events, fired by one scheduler on the animation's beat. Menus add two UI cues and the music scenes.

**Implementation skills**:
- `audio` (`software-mansion-labs/skills`, `.agents/skills/audio/`): the single `AudioContext`, buffer sources, `playbackRate`, gain nodes, `AudioManager` session options, interruptions, suspend when idle, and the `react-native-audio-api/mock` for tests. The main reference for the Web Audio backend.
- `web-audio-api` (`software-mansion/react-native-audio-api`, `.agents/skills/web-audio-api/`): Web Audio spec defaults and ranges (`AudioParam` ramps for ducking and crossfades). It is written for library contributors, so use it only as a spec reference.
- `add-haptics` (`khadinakbarlabs/expo-mobile-app-builder`, `.agents/skills/add-haptics/`): expo-haptics call shapes. Check every call against the SDK 58 docs before use, because this is an unverified community skill.
- `expo-animation` (`expo/skills`, `.agents/skills/expo-animation/`): haptic weight guidance alongside motion.
- `react-native-mmkv` (`margelo/react-native-skills`, `.agents/skills/react-native-mmkv/`): MMKV v4 instance setup and Zustand persistence.
- `zustand-persist-state` (`bkjain655/agent-skills`, `.agents/skills/zustand-persist-state/`): persist versioning and migration. It is written for the web (localStorage), so take the store patterns only.
- `expo-dev-client` (`expo/skills`, `.agents/skills/expo-dev-client/`): the new development build that the native modules need.
- `game-ui-ux` (`gamedev-skills/awesome-gamedev-agent-skills`, `.agents/skills/game-ui-ux/`): feedback that is driven by events, plus accessibility minimums.

**Calls made in the design pass** (pick, why, runner up):
- The director lives in `src/match/feedback/` because it reads `EventBatch` and the store clock and may use timers. `src/match/` may import `services/` and `stores/`. Runner up: inside `render/` (render must not drive JS audio, and the cue would hop from the UI thread to JS).
- Cue timing follows the precedent in `Callouts.tsx` (JS `setTimeout` at the summed offsets from publish, cleared on a new generation). Runner up: scheduling on the audio context's clock (tighter, but a second time base that a pause or generation change would have to cancel inside the audio graph).
- Cue table first, then any extras. Every engine event is either mapped or marked silent, so nothing is ever silently forgotten. Runner up: a list of only the events that make sound (new events would be silent by accident).
- 38 SFX files, one per cue, with pitch steps for chains, instead of variants per seat. Runner up: per character variants (more files, more curation, no gain in v1).
- Bots never vibrate the phone unless the event hits you, but their big moments sound at full volume. Runner up: bots buzz on big moments too (numbness, battery).
- The Expo Go fallback is a real backend, not a stub, so the engineer can hear the game today on the iPhone. Runner up: silence in Go (nothing to judge until the new MacBook arrives).
- Expo Go is detected with `expo-constants` `executionEnvironment`, which is one explicit check that is easy to test. MMKV and the local module also use the same "missing native module means fall back" path. Runner up: a try/catch around a native import only (works, but hides real failures in dev builds).
- Decode every SFX at app start, after the splash, without blocking it (38 short mono WAVs, about 1.5 MB). The menu loop is decoded at start, and the match loop when setup opens. At most two loops are decoded at once, roughly 16 MB each at 45 s stereo. Runner up: decode both loops at start (about 32 MB held for no reason).
- Constants live in `src/services/audio/mix.ts` (gains, fades, gaps, caps). They are not design tokens, because nothing on screen draws them. Runner up: `tokens.ts` (the drift test would then cover non visual numbers).
- Voice cap: `VOICE_CAP` 16 simultaneous SFX voices, dropping the oldest. The same cue repeated within `SAME_CUE_GAP_MS` (40) is dropped, except chain links. Runner up: no cap (a 4 seat chain plus a blast can pile up dozens of voices).
- Android plays with no audio focus, so it matches iOS ambient behavior (mix, never pause the player's music). Runner up: `gainTransientMayDuck` focus (that would duck Spotify on every SFX).
- The other audio check runs at launch, on foreground and on scene changes, not continuously, and on iOS only. Android's `isMusicActive` also counts our own SFX, so Android answers no until #20. Runner up: observe the iOS silence hint notification live (more native code for an edge case). Also weighed (cross check): drop the module for v1; the engineer kept it, iOS only.
- Countdowns follow the store, not batches, because the settle that sets `explodesAt` can publish no batch. Cues cleared by a pause are dropped, never replayed: stale thwacks after returning from the background are worse than silence.
- Prefs belong to this feature (#13), and #15 only builds the screen. Runner up: wait for #15 (then "respects settings" could not be checked here).

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

### Data model sketch (confirmed)

| Entity | Field | Type | Required | Default | Notes |
|---|---|---|---|---|---|
| `AudioPrefs` (one record, MMKV key `prefs.audio`) | `version` | number | yes | `1` | persist `version`; `migrate` fills missing fields with defaults |
| | `soundOn` | boolean | yes | `true` | gates every SFX, including UI cues and the fuse loop |
| | `musicOn` | boolean | yes | `true` | gates both loops only (stingers are SFX, gated by `soundOn`) |
| | `hapticsOn` | boolean | yes | `true` | gates every haptic |

It has no relationships and no engine state. Match state and moves are unchanged. The engine gains nothing, and `ENGINE_VERSION` does not change.

Constants (`src/services/audio/mix.ts`): `BOT_GAIN` 0.5, `BOT_DETUNE_CENTS` 50, `MUSIC_BUS_GAIN` 0.5, `DUCK_GAIN` 0.4, `DUCK_ATTACK_MS` 30, `DUCK_HOLD_MS` 600, `DUCK_RELEASE_MS` 400, `READER_MUSIC_GAIN` 0.3, `CROSSFADE_MS` 800, `MATCH_END_FADE_MS` 300, `MUSIC_TOGGLE_FADE_MS` 200, `PITCH_MAX_SEMITONES` 12, `VOICE_CAP` 16, `SAME_CUE_GAP_MS` 40, `HAPTIC_GAP_MS` 60, `LATE_DROP_MS` 250, `IDLE_SUSPEND_MS` 3000, `GO_POOL_SIZE` 3. Existing constants are reused from `src/match/budget.ts`: `CHAIN_STAGGER_MS`, `CLOCK_URGENT_MS`, `BOMB_DIGITS_MS`.

### Cue table

"You" means seat 0. "Bot" means the cue plays at `BOT_GAIN` with detune. "Full" means full gain for every seat. A blank haptic means none.

| Event (or trigger) | Condition | Sound | Gain | Haptic | Ducks |
|---|---|---|---|---|---|
| `dealt` | | `deal` | full | | |
| `startCardFlipped` | | `card.play` (rate 1) | full | | |
| `cardsPlayed` | each link `k` at `k × CHAIN_STAGGER_MS` | `card.play` at `2^(min(k,12)/12)` | you full, bot | you: `light` on link 0 | |
| `cardsPlayed` | 2 cards, at last link | `chain.2` | you full, bot | you: `medium` | |
| `cardsPlayed` | 3 cards, at last link | `chain.3` | you full, bot | you: `heavy` | |
| `cardsPlayed` | 4+ cards, at last link | `chain.4` | full | you: `success` | yes |
| `cardDrawn` | reason `draw` | `card.draw` per card | you full, bot | you: `light` (once per batch) | |
| `cardDrawn` | reason `penalty`, `bomb`, `power`, `timeout` | one `card.draw` per seat per batch, at its first draw | bot gain for every seat | | |
| `cardDrawn` | reason `blitzPenalty` | silent (`blitz.miss` covers it) | | | |
| `colorChosen` | | `wild.color` | you full, bot | | |
| `directionReversed` | | `reverse` | full | | |
| `turnSkipped` | a Block skip (no `reason`), not jumped by a slam | `skip` | full | the skipped seat is you: `light` | |
| `turnSkipped` | `reason: 'freeze'`, or a seat jumped by a slam (the `slamAt` rule in `calloutsFor`) | silent | | | |
| `turnStarted` | seat is you | `turn.you` | full | | |
| `pileReshuffled` | | `reshuffle` | full | | |
| `penaltyStacked` | | `penalty.stack` | target is you: full, else bot | target is you: `light` | |
| `penaltyBounced` | | `penalty.bounce` | `from` or `to` is you: full, else bot | `to` is you: `medium` | |
| `penaltyTaken` | | `penalty.hit` | you full, bot | you: `warning` | |
| `shieldDown` | | `shield.down` | you full, bot | | |
| `blitzCalled` | | `blitz.call` | full | you: `success` | yes |
| `blitzMissed` | | `blitz.miss` | you full, bot | you: `error` | |
| `powerArmed` | seat is you | `power.armed` | full | `medium` | |
| `powerFired` | per `powerId` | `power.freeze` / `power.wildfire` / `power.steal` / `power.shield` | full | seat or `target` is you: `heavy` | yes |
| `slamWindowOpened` | `slamTwin(batch.view)` from `@/engine` is non null | `slam.ready` at the event's own offset | full | `light` | |
| `slamWon` | seat is you | `slam.win` | full | `heavy` | yes |
| `slamWon` | a bot | `slam.win` | full | | yes |
| `heldMoveRejected` | seat is you ("Slammed!", as `calloutsFor` shows it) | `slam.thud` | full | `medium` | yes |
| store `slam.mine` becomes `'late'` | "Too slow" (not an event; a `matchStore.subscribe` as in `Callouts.tsx`) | `slam.thud` | full | `light` | |
| `timeout` | you, stage `choose` | `clock.buzzer` | full | `warning` | |
| `timeout` | you, stage `drawnDecision` ("Kept") | `clock.kept` | full | `light` | |
| countdown | your turn, 3, 2, 1 s left (AC-7) | `clock.tick` | full | `tick` | |
| `bombLit` | | `bomb.lit`, then the `bomb.fuse` loop (gain from `bombLit.holder`) | full | holder is you: `medium` | |
| `bombPassed` | | `bomb.pass` | `to` or `from` is you: full, else bot | `to` is you: `light` | |
| countdown | you hold the bomb, 5 to 1 s left (AC-7) | `bomb.tick` | full | `tick` | |
| `bombExploded` | | `bomb.blast` (fuse loop stops) | full | holder is you: `heavy` | yes |
| `matchOver` | `result.some(p => p.seat === 0 && p.place === 1)` | match loop fades, `match.win` | full | `success` | yes |
| `matchOver` | otherwise | match loop fades, `match.lose` | full | `warning` | yes |
| UI press | `Button`, `ChoiceChips` | `ui.tap` | full | `tick` | |
| UI press | Play (`cue="go"`) | `ui.go` | full | `medium` | |
| Tutorial step done (spec 0013 AC-17) | the director's step goal met | `tutorial.step` | full | `light` | |
| Silent | `matchCreated`, `drawSkipped`, `slamWindowClosed`, `moveHeld`, `meterChanged`, `frozen`, `shieldUp` | | | | |

Together with the mapped rows, this covers all 32 members of `EngineEvent['type']` today. `frozen` and `shieldUp` are silent because the matching `power.*` cue already covers them. Any event added later must be placed in a row or in the silent set (AC-2).

### State transitions

- Music scene: `none → menu ⇄ match → ended (matchOver: fade, stinger) → menu (leave match screen)`. Any scene `→ held` while `musicOn` is false, other audio is playing, or the app is in the background. `held → the current scene` when all three clear.
- Audio context: `starting → running ⇄ suspended` (background, interruption, idle), or `starting → failed` (AC-15, terminal for the session).
- Fuse loop: `off → on (bombLit beat) → on at the other gain (bombPassed beat) → off (blast, matchOver, new generation, pause, soundOn off)`.

### API surface

| Function | Inputs | Outputs | Called by | Key errors |
|---|---|---|---|---|
| `cuesFor(batch)` (`src/match/feedback/cueMap.ts`, pure) | `EventBatch` (`events`, `durations`, `view`) | `Cue[]`: `{ id, delayMs, gain, rate, haptic?, ducks }`, built from the `Record<EngineEventType, (e, ctx) => Cue[]>` map | director, tests | none |
| `countdownsFor(view, clock, uiNow)` (pure) | `PlayerView`, `MatchClock` (null guarded), now | `{ id, delayMs }[]` for clock and bomb ticks | director, on each `matchStore` change | none |
| `startFeedback(runner)` (`src/match/feedback/director.ts`) | match runner | unsubscribe function (runner and `matchStore` subscriptions) | `MatchScreen`, subscribing where `Callouts.tsx` does | none (errors swallowed per AC-15) |
| `activeLeft` (moved to `src/match/activeClock.ts`, re-exported from `src/render/activeClock.ts`) | clock, UI now, deadline | ms left | director, existing render callers | none |
| `startAudio()` (`src/services/audio/index.ts`) | none | `Promise<void>`; picks the backend, sets the session, decodes SFX and the menu loop | root `_layout.tsx` after splash | resolves even on failure (backend `none`) |
| `playCue(id, { gain, rate, ducks })` | cue id, options | none | director, UI | unknown or unloaded id → no-op |
| `startLoop(id, gain)` / `setLoopGain` / `stopLoop` | `bomb.fuse` | none | director | no-op when off |
| `setMusicScene(scene)` | `'menu' \| 'match' \| 'none'` | none | `useMusicScene` | held per state transitions |
| `endMatchMusic(won)` | boolean | none | director at `matchOver` | none |
| `backendName()` | none | `'webaudio' \| 'expoaudio' \| 'none'` | dev panel | none |
| `haptic(level)` (`src/services/haptics.ts`) | `HapticLevel` | none | director, UI | none (a platform error is swallowed and logged once) |
| `isOtherAudioPlaying()` (`src/services/otherAudio.ts`) | none | boolean | music | the module is missing → `false` |
| `OtherAudio.isOtherAudioPlaying()` (`modules/other-audio`, Swift only in v1) | none | boolean (sync) | `otherAudio.ts` on iOS | none |
| `useMusicScene(scene)` (`src/ui/useMusicScene.ts`) | scene | none | Home, setup, characters, match screens | none |
| `useSettings` (`src/stores/settingsStore.ts`) | none | `AudioPrefs` and `setSoundOn`, `setMusicOn`, `setHapticsOn` | dev panel, audio, haptics, later #15 | none |
| `onScreenReaderChange(fn)` (`src/services/screenReader.ts`, new) | listener | unsubscribe | music | none |
| `Button` / `ChoiceChips` `cue` prop | `'tap' \| 'go' \| 'none'` (default `'tap'`) | sound and haptic on press | screens | none |

### Value sourcing

| Action | Value produced | Source |
|---|---|---|
| any cue | fire time | `performance.now()` at listener entry plus the summed `batch.durations[0..i−1]` (the same pattern as `calloutsFor`) |
| chain link | link index `k`, time | the index in `cardsPlayed.cards`; `k × CHAIN_STAGGER_MS` |
| chain link | pitch | `2^(min(k, PITCH_MAX_SEMITONES) / 12)` |
| chain stinger | tier | `cardsPlayed.cards.length` |
| any cue | you or a bot | the event's seat field (`seat`, `holder`, `to`, `target`) compared to `0` |
| bot cue | detune | `Math.random`, uniform in ±`BOT_DETUNE_CENTS` |
| power cue | which file | `powerFired.powerId` |
| power haptic | hits you | `powerFired.seat === 0` or `powerFired.target === 0` |
| `slam.ready` | you hold a twin | `slamTwin(batch.view)` from `@/engine` (non null) |
| `slam.thud` (slammed) | when | `heldMoveRejected` with `seat === 0` |
| `slam.thud` (too slow) | when | store `slam.mine` changes to `'late'` |
| `cardDrawn` (other reasons) | which draw sounds | the first `cardDrawn` per seat per batch with that reason |
| clock ticks | when | store `view.turn.deadline` and `view.current === 0`, `activeLeft(clock, performance.now(), deadline)` from `src/match/activeClock.ts`, `CLOCK_URGENT_MS` |
| bomb ticks | when | store `view.bomb.holder === 0`, `view.bomb.explodesAt`, same `activeLeft`, `BOMB_DIGITS_MS` |
| fuse loop gain | you or a bot | `bombLit.holder`, then `bombPassed.to` (events); `view.bomb.holder` on a restart |
| match stinger | won | `matchOver.result.some(p => p.seat === 0 && p.place === 1)` |
| paused | yes or no | store `clock.pausedAtMs !== null`, through `matchStore.subscribe` |
| UI cue | fires | `Button` `onPress` when enabled; `ChoiceChips` selection change |
| generation | changed | `batch.generation` |
| gates | on or off | `settingsStore` `soundOn`, `musicOn`, `hapticsOn` |
| music held | other audio | `isOtherAudioPlaying()` at launch, foreground and scene change; iOS `secondaryAudioShouldBeSilencedHint`; Android and Expo Go always `false` |
| music gain | reader on | `onScreenReaderChange` (new, fans out from `learn()`) |
| backend | which | `expo-constants` `executionEnvironment`, then the lazy `require` result; `none` after every start failure |
| haptic call | platform | `Platform.OS` |

### Key invariants

- The engine and bots are untouched. Feedback only reads `EventBatch`, the store clock and prefs, and never sends a move.
- Every `EngineEvent['type']` appears in the cue map, either mapped or in the silent set (enforced by the typecheck).
- One `AudioContext` per app (Web Audio backend). One scheduler owns every feedback timer.
- No React state or Zustand update per cue. The director calls services directly. Prefs are read through `getState()`, not subscribed per cue.
- No audio decode on the JS thread during a match.
- Audio never throws into the UI. Haptics work whatever state audio is in.
- The app never stops or ducks another app's audio.

### Security model

There is no user data beyond three local booleans, no network, and no permissions: playback needs no microphone and no background audio mode. The react-native-audio-api config plugin is set with no recording or background options, so the build adds no new iOS usage strings or Android permissions. The asset licenses must be CC0 (AC-18), because a non commercial or attribution license would be a legal risk at launch.

### Configuration required

There are no new environment variables or secrets. These are new native pieces (CNG, configured in `app.config.ts`, never in `ios/` or `android/`):
- `react-native-audio-api` with its config plugin (no background or recording options).
- `expo-audio` and `expo-haptics` (`npx expo install`).
- `react-native-mmkv` v4 and its peer `react-native-nitro-modules`.
- `modules/other-audio`, a local Expo module (`npx create-expo-module@latest --local`), autolinked.
- A new EAS development build (counted against the free 15 iOS builds a month).

### Critical test scenarios

- Happy path: a scripted batch with a 3 card chain by you gives three `card.play` cues at 0, 90 and 180 ms with rising rates, then `chain.3` with a `heavy` haptic. The same chain by a bot gives the same at `BOT_GAIN` with no haptic. Verifies **AC-2**, **AC-3**, **AC-4**, **AC-5**.
- Failure case: the engine mock throws on start, so every `playCue` is a no-op, haptics still fire, one breadcrumb is logged and one warning is sent. One asset decode rejects, so only that cue is silent. Verifies **AC-15**.
- Pause and generation: a pause between publish and a cue's time cancels it, and resume arms the countdowns again from the frozen clock. A new generation clears every pending cue. Verifies **AC-3**, **AC-7**.
- Prefs: `soundOn` off mid match stops the fuse loop and silences later cues. A stored v1 record missing `hapticsOn` loads with `true`. Verifies **AC-1**.
- Other audio: with the module mock returning true, `setMusicScene('menu')` starts no loop while `playCue` still plays. Verifies **AC-10**.
- Permission: not applicable (no roles or remote data). The closest check is the production variant redirecting away from the dev panel, so prefs can only change through the store API. Verifies **AC-19**.

## Build plan

Skateboard: each slice leaves a shippable app. Slice 2 is the core feel (SFX and haptics in a match), slice 3 adds music, and slice 4 proves it.

1. **Foundations.** Install `expo-haptics`, `expo-audio`, `react-native-audio-api` (config plugin), `react-native-mmkv` and `react-native-nitro-modules` with `npx expo install`, and check each API against the SDK 58 docs. Add `src/stores/persist.ts` (MMKV with the memory fallback) and `settingsStore`. Add `src/services/audio/` (`AudioEngine` interface, `webAudio.ts`, `expoAudio.ts`, `cues.ts` registry, `mix.ts`, backend pick, session setup, SFX decode at start, failure handling with Sentry) and `src/services/haptics.ts`. Shortlist the 37 CC0 SFX into `assets/sounds/sfx/` with `CREDITS.md` and the credits test. Add the dev panel's Audio section. Start an EAS development build. Satisfies **AC-1**, **AC-6**, **AC-11**, **AC-15**, **AC-16**, **AC-18**, **AC-19**.
2. **SFX and haptics in the match (the skateboard).** Move `activeClock.ts` to `src/match/` (render re-exports it). Add `cueMap.ts` with the full Cue table, `countdownsFor`, and the director (scheduler, generation and pause clearing, late drop, voice cap, same cue gap, fuse loop) started from `MatchScreen`. Add the `cue` prop on `Button` and `ChoiceChips`. Get the engineer's sign off on the SFX shortlist by ear in Expo Go. Satisfies **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-7**, **AC-8**, **AC-17**, part of **AC-18**.
3. **Music.** Add the `modules/other-audio` local module (iOS Swift only) and `otherAudio.ts`, the two CC0 loops with credits, `setMusicScene` with crossfade and decode on demand, `useMusicScene` on the four screens, the match end fade and stingers, ducking, the screen reader gain with the new listener, and lifecycle handling (background, foreground, interruptions, idle suspend). Satisfies **AC-9**, **AC-10**, **AC-12**, **AC-13**, **AC-14**.
4. **Proof.** Run the iPhone 11 Expo Go perf run (`pnpm start:go:perf`), then write `e2e/audio.yaml`. Run the dev build perf run, the Maestro flow and the dev build playtest once a dev build can be installed (owed to the new MacBook, see Follow-up), and the Expo Go playtest now. Satisfies **AC-20**, **AC-21**, **AC-22**.

## Consequences

**Positive**:
- One table over events makes every sound reviewable in one place. A new engine event cannot ship silent by accident.
- You can hear the game today in Expo Go, and real builds get low latency mixing, pitch steps and ducking.
- Prefs and the MMKV adapter are in place for #15 Settings and #16 Profile.

**Negative / tradeoffs**:
- Two audio backends to keep in step. Expo Go is not the shipped experience (no ducking, maybe no pitch steps), so final feel can only be judged on a dev build. There is no installable dev build until the new MacBook arrives (no paid Apple account).
- Three new native dependencies and a local native module (Swift) to maintain through SDK upgrades.
- The other audio check is a snapshot (launch, foreground, scene change) and iOS only, so music started in another app mid match is not noticed until the next scene change, and on Android our loop always plays over theirs.
- A pause drops pending cues, so a cue due during a pause is lost.
- About 3 MB of bundled audio and up to about 32 MB of decoded music during a crossfade.
- Haptics cannot be checked in a simulator, only on a device, so the feel of AC-6 waits on a device build or Expo Go.
- JS timers can be ±16 ms off the frame. That is fine for cues, but it is not sample accurate.

**Neutral**:
- The new dev client must be built through EAS before slice 1 can be tested outside Expo Go.
- Asset curation is a human step (listening), and it gates the close of slice 2.
- `AGENTS.md` gains new skills and a declined MCP line (via `/sync`).

## Follow-up

- [ ] Owed on the new MacBook (or once a dev build can be installed): AC-20 on the Web Audio backend, AC-21 `maestro test e2e/audio.yaml`, and the dev build part of AC-22 (ducking, pitch steps, other audio module).
- [ ] #15 Settings: build the screen on `settingsStore` (`useSettings`); no new storage.
- [ ] #14 Tutorial: reuse the Cue table; any tutorial only cue gets added there, not hardcoded.
- [ ] Android haptics and audio checks stay parked under scope #20 (no Android device), along with an Android other audio check that ignores our own SFX.
- [ ] `/sync`: add `audio`, `web-audio-api`, `add-haptics`, `react-native-mmkv` and `zustand-persist-state` to `AGENTS.md` `## Agent skills`. Area scoped skills (audio) could live in a nested `src/services/AGENTS.md`. Record the declined community MCP servers (React Native Expo MCP, metro-mcp) on the `Declined:` line.
- [ ] `/sync`: spec 0001's audio row ("Candidate: react-native-audio-api") is now confirmed by this spec. Update its table line.
- [ ] Before launch (#19): confirm every `CREDITS.md` entry is still CC0 at its source.
