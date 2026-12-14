# Review, feat/slam-in, 2026-12-07

**Reviewed by**: Claude Sonnet 5.5, fresh review pass (author model not recorded)
**Scope**: 62 files, commit range c471d85..9fd5fd9 (PR #5, already merged, reviewed after the fact), docs/.agent-cache ignored. Line numbers are as of 9fd5fd9. "At HEAD" means main (1ab3534) in the review worktree.
**Verdict**: Approve with nits

Tests were not run in this pass. Findings come from reading the diff, the spec (0009 index.md, verify.md) and the code at the tip.

## Summary

The change builds the Slam-In twist end to end. The engine slot (window, claims, held moves, winning slam) is built, the bots roll "notice" and reaction times, and the runner stamps taps on the UI thread and converts them with a measured clock offset. The table gets a draining window ring, a twin glow, a slam snap and shockwave, and the callouts and result line. The layering is respected: engine purity holds, `render/` and `ui/` never import `bots/`, and moves go through the runner. The engine rules are tight, and the runner's catch-up and staleness logic is carefully reasoned. I found no blockers or majors. The headline issues are a UI cue that is never cleared when a window is cut off by the match-cap end, a gesture-only tap path that may regress slow presses and VoiceOver activation on hand cards, and device-only ACs (12 to 16, 19 to 21) that remain unverified.

## Minor

### 🟡 Slam cue stays `open` when the match ends mid-window, `src/engine/rules/end.ts:33` and `src/match/runner.ts:478`
**Problem**: `endMatch` nulls `slamWindow` without emitting `slamWindowClosed`. The runner only closes its `WindowTrack` on that event (`trackSlam`, line 478). The match-cap tick (`tick` step 4 in `apply.ts`) can end the match while a window is open, because `closeSlamWindow` returns early unless `closesAt === ctx.at`. Every other end path (a winning play never opens a window, a winning slam or held play ends after the close event) is fine.
**Why it matters**: `store.slam.open` stays true on the result screen. `SlamFx` keeps mounting the ring (it sits at 0 and draws nothing, but the frame callback keeps running). If the human holds the twin and has claimed it, `Hand` keeps the twin lifted with its glow, because the selector at `Hand.tsx:372-377` returns `cue.twin` for `mine === 'claimed'` without checking the phase. It is rare (the cap is long), and it is still present at HEAD (end.ts line 33 is unchanged).
**Suggested fix**: Close the cue in the runner when `overEvent` is seen (set `s.win.open = false` and republish the cue), or have `endMatch` emit `slamWindowClosed` with a null winner when a window was open. Add a runner test for a cap end mid-window.

### 🟡 Hand and draw pile taps moved from Pressable to a gesture-only path, `src/render/table/Hand.tsx:188` and `src/render/table/Piles.tsx:114`
**Problem**: Both used to be `Pressable` (`onPress`), which accepts any press length and responds to assistive activation. They are now `useTapGesture` handlers with no `maxDuration` set, and the tap fires only from `onActivate`. Two risks. First, a gesture tap has a default maximum press duration (I believe 500 ms in Gesture Handler 3, which I could not confirm here because there is no `node_modules` in the worktree), so a slow or deliberate press may do nothing, with no shake or feedback. Second, the draw pile gets an explicit `activate` accessibility action (`Piles.tsx:143`, handler at line 110), but hand cards get no equivalent. A VoiceOver double tap on a card now relies on the synthesized touch reaching the gesture recognizer. Accessibility is a stated requirement (AC-16), and it is unverified on device.
**Why it matters**: Players with motor impairments or a slow press, and screen reader users, could find cards that do not respond. It is the signature interaction of the game.
**Suggested fix**: Set an explicit generous `maxDuration` on both tap gestures (or none, if the hook supports it) and add an `activate` action to hand cards that routes through `runner.tapCard` with a JS stamp. Verify with VoiceOver on a dev build as part of AC-16.

### 🟡 A flick or one-card slide of your twin plays it instead of slamming, `src/render/table/Hand.tsx:600-603`, `src/match/runner.ts:1154-1157`
**Problem**: `onFlick` and a one-card `playChain` go through `tapIn`, which skips `slamTap`. This is documented as intended ("a flick never slams", AC-5). Consequence: a flick on your twin while its window is open sends a play, which the engine holds (current seat) or rejects, and the twin's own claim is not sent. For the next seat it holds the twin as its turn move. A player who habitually flicks to play will lose the slam and may queue an unwanted play.
**Why it matters**: The twin is lit and lifted, so players will flick it as they flick every other card. At minimum the result is confusing. The held play can also be a play the player did not mean (it waits dimmed, and the rest of their turn is spent).
**Suggested fix**: Decide explicitly. Either treat a flick on the lit twin as a slam (stamped on the JS thread, so lagMs absorbs it), or ignore and shake it while its window is open. Cover whichever is chosen with a Hand test.

### 🟡 A queued turn entry can leave a bot stuck if its held move is rejected at the close, `src/match/runner.ts:849-867` with `src/engine/rules/slam.ts:152-156`
**Problem**: `applyHeld` can emit `heldMoveRejected` with no slam and no state change. In that case the turn stays in `choose` for the same seat, the queued `turn` entry is already consumed, and no settle is scheduled (`runTick` only schedules one when the stage is `awaitingSettle`). A bot would then never move again, and the match stalls. I could not find a reachable path. The move is validated on a scratch copy when held, and only a slam changes state before the close, which drops the held move another way. It is a latent stall if a future twist (Bomb, Shot Clock interplay) changes state at the close.
**Why it matters**: A stalled match has no recovery in the runner. The engine comment "the rule mutates only on success" is the only guard.
**Suggested fix**: After a tick that closes a window with no slam and a rejected held move, have the runner re-run the turn decision for the current seat (or add a test that pins the invariant by crafting a state where the held move fails at the close).

### 🟡 e2e/slam.yaml depends on a wall-clock race, `e2e/slam.yaml:5-9` (unrun, AC-19)
**Problem**: The flow relies on a bot playing "about 3.7 s in" and a tap landing within 1200 ms of the window. The comment says the harness wins this with a tap from 50 to 1100 ms, but a real device or a cloud simulator has no such margin. The flow has not been run (verify.md AC-19).
**Why it matters**: Flaky e2e that gets ignored. Also unrun means AC-19 is not met.
**Suggested fix**: Run it once on a dev build and record the result in verify.md. If it flakes, widen the window for the e2e build only.

### 🟡 Device-only acceptance criteria are not yet verified, `docs/specs/0009-slam-in/verify.md` (AC-12 to AC-16, AC-19 to AC-21)
**Problem**: The ring, glow, snap, VoiceOver flow, the iPhone 11 perf check (under 1% janky frames) and two playtests per difficulty are listed as "on device" or "not run yet". The ring runs a frame callback and a Skia path draw on every window, and the perf check is the one that would catch a regression.
**Why it matters**: The UI-thread timing and clock offset are the heart of the feature, and they are the part jest cannot exercise.
**Suggested fix**: Run these on an EAS development build before treating the spec as done, and tick them in verify.md.

## Nits

- ⚪ `src/render/table/Hand.tsx:185`, `tapped` reads `dragged.get()` (a UI-thread shared value) from the JS thread. It works, but a ref mirrored by `scheduleOnRN` would match how `slidRef` is done.
- ⚪ `src/match/runner.ts:1013`, the late-tap window (`LATE_TAP_MS`) is measured in wall time, so a pause inside the 900 ms extends nothing and shortens the "Too slow" window. Harmless.
- ⚪ `src/match/runner.ts:1004`, `sendHeldSlam` claims at `opensAt + SLAM_FLOOR_MS` for every early tap, so all early taps tie on reaction time. Fine for one twin holder, but worth a comment that this is deliberate.
- ⚪ `src/ui/match/Callouts.tsx:274-280`, `slamDetails` reads `reactMs` from the store when the callout is shown (after its delay), not from the batch. It is correct today because no new window can open inside the 600 ms budget, but the coupling is implicit.
- ⚪ `src/render/effects/SlamFx.tsx:89-92`, the frame callback keeps writing after the ring reaches 0 until the cue closes. Cheap, but it can stop once `left` hits 0.

## Strengths

- The engine slot follows spec 0002 AC-22 and AC-23 closely. Validation order is fixed, claims are stored and applied only at the close, ties use the seeded RNG in seat order, and a held move is checked twice (at hold time on a scratch copy, again at the close). `slamTwin` / `slammableOf` give one shared definition of "your twin" for the view, the bots and the runner.
- The tap path is thoughtfully built. A UI-thread touch-down stamp with a measured clock offset (shortest of 5 round trips), a floor of 150 ms so a tap on a landing card cannot beat a held move, the clamp into the window, the deadline grace so a tap that arrives late on the JS thread still counts, and dropping a touch that spans a pause.
- Queue ordering and staleness are explicit and shared (`src/bots/queue.ts`) between the runner and the arena, with an arena parity test pinning the two together. `turnCount` in the stale check handles the two-seat slam that hands the turn straight back.
- Layering rules hold: engine and bots stay pure, `ENGINE_VERSION` is bumped with a note, state and moves stay plain JSON, per-frame ring progress runs in a worklet from the store's clock, and Reduce Motion has a fallback for every effect.
- Test depth is high: 554 lines of engine scenario tests plus a 1000-match property run, runner tests for the pause, early, late and held paths, and a bot race test that pins the target cancel rates by difficulty.

## Test coverage

Not run in this pass. By reading: the engine rules (windows, claims, ties, held moves, Draw 2 stacks, chains, Blitz arming, match end, error codes) are covered by `slam.test.ts` plus a 1000-match simulation. Bots are covered by `slamRace.test.ts` and the arena parity and measure suites. The runner is covered by `runnerSlam.test` (pause, early and late taps, held and settled paths). The UI is covered by `handSlam.test`, `slamFeel.test` and `uiClock.test`. Gaps worth adding: the match-cap end while a window is open (store cue and ring), a flick on a lit twin, and the held-move-rejected stall case. The Skia ring itself, the VoiceOver flow and the e2e flow have no automated run (see the device AC finding).
