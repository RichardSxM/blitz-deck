# 0012. Rationale: sound, music and haptics

Decision record for [index.md](index.md). `/develop` does not need this file.

## Context

Blitz Deck is a fast neon arcade card game. Its matches already have heavy motion feedback (flights, callouts, bursts, shakes), but they make no sound and no vibration. Specs 0004, 0007, 0008, 0009, 0010 and 0011 each deferred their sound and haptic moments to scope row #13, and spec 0001 named react-native-audio-api as the audio candidate and expo-haptics as the haptics library, to be confirmed here. The row's bar is that every key action has sound and haptics, audio respects the silent switch and settings, and nothing stutters during play.

The forces:
- **Timing.** The runner publishes one `EventBatch` per move, with per event `durations`. Motion plays across those durations, so feedback that fires on receipt would run ahead of the cards. A 4 seat match can stack chains, draws and a blast within one second.
- **Many overlapping short sounds.** A chain of 4 is 4 plays 90 ms apart plus a stinger, sometimes over a fuse loop and music, so the engine must mix overlapping one shots cheaply and change pitch per play.
- **The test device.** The engineer has an iPhone 11, no paid Apple account, and a 2015 Mac that cannot build SDK 58. On screen checks run in Expo Go, which bundles expo-audio and expo-haptics but not react-native-audio-api or MMKV. A new MacBook is coming.
- **Free only budget.** Assets must cost nothing and be safe for commercial release. Many free AI music tiers forbid commercial use.
- **Polite audio.** A casual game must follow the silent switch and leave the player's own music alone.
- **The house rules.** The engine stays pure, per frame work stays off React state, native code goes through CNG and `src/services/`, and every control gets a `testID`.

## Options considered

### Option 1: react-native-audio-api with an expo-audio fallback for Expo Go (chosen)

One `AudioEngine` interface with two backends: Web Audio (react-native-audio-api) in dev and production builds, and a pooled expo-audio version in Expo Go.

**Pros**:
- Low latency overlapping one shots, `playbackRate` pitch steps, and gain ramps for ducking and crossfades in the shipped app.
- Audible today in Expo Go on the engineer's iPhone.
- Confirms spec 0001's candidate.

**Cons**:
- Two backends to keep in step, and the Expo Go sound is not the final sound.
- It adds a native module and a new dev build.

### Option 2: expo-audio only

One first party backend everywhere, with a player pool for rapid cues and stepped volume for fades.

**Pros**:
- One code path, and it works in Expo Go and builds alike.
- First party, so it follows Expo SDK upgrades.

**Cons**:
- Each sound is a player object. Rapid overlapping SFX need pools, latency is higher, and pitch control depends on rate without pitch correction.
- No real ducking or sample smooth fades. Drops spec 0001's candidate.

### Option 3: react-native-audio-api only

Web Audio everywhere, and the game stays silent in Expo Go.

**Pros**:
- One backend, the best mixing, and no fallback code.

**Cons**:
- Nothing can be heard on the engineer's iPhone until a dev build can be installed (the new MacBook or a paid account), so slice 2 could not be judged by ear.

## Rationale

The shipped feel needs what Web Audio is built for: dozens of short overlapping sounds, per play pitch for rising chains, and smooth gain ramps so big moments cut through the music. That rules out Option 2 as the main engine. But the only device available today runs Expo Go. Option 3 would leave the most important slice (SFX in the match) untestable by ear for weeks. A thin second backend behind the same interface costs about one file and a contract test, and it turns "wait for the MacBook" into "listen tonight". The fallback is honest about its gaps (no ducking, maybe no pitch steps), and the dev build checks are listed as owed.

The other calls follow the same forces. Firing on the animation beat (the `Callouts.tsx` precedent) keeps sound and motion in step without touching `render/`. An ambient session that never takes audio focus respects the switch and the player's music on both platforms. Detecting other audio needs a tiny local module, because neither audio library exposes the check. CC0 only assets keep a free budget legally safe with no credits screen. The prefs store lives here so "respects settings" is checkable now and #15 only adds a screen.

The engineer chose every recommended pick in the design pass, including the Expo Go fallback and the MMKV memory fallback, once the Expo Go constraint was raised.
