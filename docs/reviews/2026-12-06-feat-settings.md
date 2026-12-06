# Review, feat/settings, 2026-12-06

**Reviewed by**: Claude Sonnet 5.5 (author on a different model)
**Scope**: about 214 files, branch vs main (source files read in full, tests sampled, binary assets skipped)
**Verdict**: Approve with nits

## Summary
The branch adds three features on one base: sound, music and haptics (spec 0012), the tutorial (spec 0013) and Settings with a remembered setup (spec 0014). The quality is high. The audio service is well layered, every backend failure is contained, the runner's new hold feature is carefully built, and the engine stays pure. I found no blockers and no majors. The findings below are small robustness gaps and test hygiene issues, including the cause of the Jest worker warning.

## Minor

### Jest worker leak: audio suites never reset the audio service, `src/services/audio/__tests__/audioService.test.ts` and `backends.test.ts`
**Problem**: I found the source of "a worker process has failed to exit gracefully". Running each file alone with workers, only these two suites print it. They have a `beforeEach` that calls `resetAudioForTests()` but no `afterEach`. After the last test, `attachMusic` has left a real 3 second `idleTimer` (`IDLE_SUSPEND_MS`, from `rearmIdle` in `src/services/audio/music.ts:98`) and an `AppState` listener alive. `music.test.ts` has an `afterEach` (line 122) and does not leak.
**Why it matters**: Slow or flaky test shutdown, and it hides real leaks later.
**Suggested fix**: Add `afterEach(() => resetAudioForTests())` to both suites. Optionally call `.unref?.()` is not needed once reset runs.

### Persistence write can throw into a press handler, `src/stores/persist.ts:50`
**Problem**: `kvStorage.setItem` calls MMKV `set` with no try/catch. Zustand's `persist` writes synchronously inside `set()`, so an MMKV failure (disk full, corrupted store) throws out of `setSoundOn` and the other setters, and out of the setup chip taps.
**Why it matters**: A rare storage fault turns a toggle tap into an unhandled error instead of a quiet failure to save. The audio service is careful never to throw to the UI, but the stores are not held to the same rule.
**Suggested fix**: Wrap `getItem`, `setItem` and `removeItem` in try/catch, report once through `addBreadcrumb`, and fall back to returning null or doing nothing.

### Silent fallback to memory storage, `src/stores/persist.ts:36`
**Problem**: If `createMMKV` throws on a real build (not Expo Go), the catch silently switches to memory. The player loses all prefs and the tutorial progress on every launch, with no breadcrumb or warning.
**Why it matters**: A broken native module would look like "settings never save" and be hard to diagnose from Sentry.
**Suggested fix**: Add one `addBreadcrumb` when the fallback happens outside Expo Go. The module is a lazy require, so check for a cycle with `sentry.ts` first.

### Double tap on the last drill card can finish twice, `src/match/tutorial/director.ts:379`
**Problem**: `next()` on the `drillDone` panel for the last drill calls `finish('finished')` and never clears the panel or marks the director finished. A second Next tap before React unmounts the card calls `finish` again, so `onEnd` runs twice and `startFirstMatch` pushes two `router.replace` calls.
**Why it matters**: Two replaces can stack or flash the match twice on a fast double tap. Low odds, but easy to close.
**Suggested fix**: Guard `finish` with a flag (reuse `disposed` or a new `ended`), or clear the panel at the start of `finish`.

### Scripted `keep` is dropped silently, `src/bots/scripted.ts:68`
**Problem**: `keepPending` is cleared when the next decision arrives, but if the stage is not `drawnDecision` the code falls through and consumes the next script entry instead. A `{ draw, keep }` entry whose drawn card turned out unplayable shifts every later scripted turn by one.
**Why it matters**: Drill scripts would drift without any breadcrumb. The current drills may not hit this, but the content is easy to edit.
**Suggested fix**: Either leave a breadcrumb through `onRanOut` style reporting, or test and document that `keep` only follows a draw that the script knows is playable.

### Timers in the spotlight are not cleared on unmount, `src/ui/tutorial/SpotlightLayer.tsx:127` and `:140`
**Problem**: The `setTimeout` calls for the reduced motion fade and for `focusTarget` are guarded by `seq`, but `seq` only changes when the effect reruns. After unmount they still fire and write shared values or move screen reader focus to a node that is gone.
**Why it matters**: Harmless in practice (writes to dead shared values, `findNodeHandle` returns null), but it is the same kind of leak the rest of the branch avoids.
**Suggested fix**: Bump `seq.current` in an unmount cleanup, or keep the handles and clear them.

### Failed music decode is never retried, `src/services/audio/music.ts:150`
**Problem**: `loading` keeps the id after a decode failure, so `loadMusic` never tries that loop again for the session.
**Why it matters**: One transient decode error means no music of that scene until the app restarts. It is logged as a breadcrumb, so this is a quality choice more than a bug.
**Suggested fix**: Delete the id from `loading` in the catch so the next scene change retries.

### Web Audio start can leak a context on failure, `src/services/audio/webAudio.ts:99`
**Problem**: `start()` creates the `AudioContext` and buses, then awaits `resume()`. If that throws, `tryBackend` falls through to expo-audio but the first context is never closed.
**Why it matters**: A half open native context competing with the fallback backend.
**Suggested fix**: In a catch inside `start`, close the context before rethrowing.

### Hold publishes as a pause, so feedback relies on listener order, `src/match/runner.ts:608` with `src/match/feedback/director.ts:174`
**Problem**: The runner publishes a hold as `clock.pausedAtMs`, and the feedback director clears all pending cue timers on a pause. The batch that completes a tutorial step starts the hold in the tutorial director's listener, which is subscribed before the feedback director, so the batch's own cues are scheduled after the clear. That works today only because of subscribe order.
**Why it matters**: If the subscribe order ever flips, the sound of the move that completed a step would be dropped. There is no test that pins this.
**Suggested fix**: Add one test that starts a hold inside a batch and asserts that batch's cue still plays, or have the feedback director read `onHold` and skip the clear for holds.

## Nits
- `docs/specs/0013-tutorial/index.md` AC-12 still says "the setup store is memory only"; spec 0014 AC-8 changed that. Worth a one line pointer.
- `src/ui/Toggle.tsx:66` and `src/ui/settings/SettingsScreen.tsx:224`, `Math.max(size.hit.min, size.hit.min * scale)`: if `scale` can be below 1 this is a floor, which is fine, but a small helper would remove the repeated expression (also used in HomeScreen).
- `src/services/audio/webAudio.ts:34`, `rampTo` reads `param.value` as the ramp start; on react-native-audio-api this may not reflect an in flight ramp, so a duck interrupted mid ramp could jump. Worth a device check rather than a change.
- `src/services/audio/index.ts:44`, `fail()` stringifies the error into breadcrumbs; fine, but audio errors can be chatty during a bad session. A per session cap would help.

## Strengths
- Audio service design: one engine interface, two backends behind lazy requires, every call guarded, one Sentry warning per session, music and context lifecycle (holds for background, interruption and idle) serialized through a promise chain.
- The runner's `hold` is correct across pause and hold overlaps (`frozenAt`, `rawActive`, and the early start rule on pause and resume); I traced the four orderings and the accounting is consistent. It is also covered by `runnerDrill.test.ts`.
- Engine purity is intact: no React, timers, `Date.now` or `Math.random` in `src/engine` or `src/bots`, and the new `deal` path validates input with clear errors and bumps `ENGINE_VERSION`.
- `sanitizePrefs`, `sanitizeSetup` and `sanitizeProgress` each recover field by field, run from both `migrate` and `merge`, and are unit tested.
- Tutorial director is headless and injectable (timers, runner factory, progress writer), with a thin gate wrapper that keeps the real runner untouched.
- No eslint disables beyond two justified lazy `require` lines; the native iOS module is tiny, optional on every other platform and wrapped in `src/services/otherAudio.ts`.
- Interactive controls consistently carry a `testID` and an accessibility role (`switch`, `link`, `button`).

## Test coverage
Coverage is broad for the branch: audio service, backends, music lifecycle, haptics, stores (including restart simulation), settings screen, gate, drills, runner drill mode and e2e flows for audio, tutorial and settings. The gaps are the ones listed above: no test pins the feedback director against a hold started inside the same batch, no test for a storage that throws on write, no test for a double Next on the last drill card, and the two audio service suites lack teardown (the source of the worker warning). I ran the stores, services and settings suites (224 tests) and they pass.
