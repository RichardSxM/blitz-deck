# Review, feat/match-table (feature #5), 2026-12-02

**Reviewed by**: Sonnet 5.5 (author on a different model per the /check flow)
**Scope**: 59 files, branch vs f94bbe7 (match table work only)
**Verdict**: Approve with nits

## Summary
Adds the match runner (active-time clock, timers, pump, pause, held tap, failure freeze), starter bots, the match store, the table render layer (timeline, hand, piles, flights), the HUD/overlays, the `/match` route and tests. The runner is carefully built: every timer is keyed to a generation and cleaned on dispose, engine time ordering (runner moves, then ticks, then the move) is correct, the Sentry payload carries only seed, setup, engine version and moves, and params validation is tight. No blockers or majors found; the issues are latent (#11 timeouts), visual-only pause gaps and test gaps in the thin lifecycle glue.

## Minor
### 🟡 Ticks never schedule a settle, `src/match/runner.ts:370`
**Problem**: `pumpTicks` publishes tick batches but never calls `scheduleSettle`/`afterSettle`. Today ticks only expire BLITZ! windows (`engine/apply.ts:31`), which never enter `awaitingSettle`.
**Why it matters**: When #11 adds turn and draw-decision timeouts, a tick that hands the turn on will leave the match waiting for a `settle` nobody sends (a hang, no error).
**Suggested fix**: After each tick, if the stage is `awaitingSettle`, schedule the settle from the batch budget (as `afterSeatMove` does). Add a note or test in the #11 spec.

### 🟡 Held tap applies at the settle target, and a tap during a late settle is held, `src/match/runner.ts:522,612`
**Problem**: `yourTurnSettling` is true until the settle timer actually runs. Under a JS stall the settle target can already be in the past, so a tap stamped after it is held and then applied at the earlier settle time.
**Why it matters**: The move is stamped earlier than the real tap. Harmless for plays, but it can place a play before a BLITZ! deadline the player really missed, and it differs from AC-16's "stamp at arrival".
**Suggested fix**: In `tapCard`/`tapDraw`, call `catchUp(s, stamp)` first so a settle already due runs before deciding to hold.

### 🟡 Pause does not pause the presentation timers, `src/render/table/timeline.ts:180`, `src/ui/match/Callouts.tsx:155`
**Problem**: The timeline's land/snap timers, flights, hand arrivals and callout timers run on wall time while the runner clock is paused.
**Why it matters**: Pausing mid deal or mid play lets the table finish animating under the overlay, and callouts keep expiring. Not corrupting (the snap goes to the batch view), but "nothing moved" (verify step 9) holds only for logic.
**Suggested fix**: Accept and document, or have the timeline and callouts freeze on `status === 'paused'`.

### 🟡 Hand re-renders on every timeline change, `src/render/table/Hand.tsx:161`
**Problem**: `useStore(timeline.store).generation` subscribes `Hand` to the whole timeline state, so every flight spawn and landing re-renders every `HandCard` (new `onTap` closure each time). `Discard` and `Flights` do the same, which is fine for them.
**Why it matters**: Extra renders during the busiest animation moments, on the target low end device.
**Suggested fix**: Select only `generation` (or keep it in a ref) if `useStore` supports a selector.

### 🟡 Render crash report has no match context, `src/ui/match/ErrorPanel.tsx:68`
**Problem**: `MatchCrashScreen` calls `reportError` with only tags, so a render crash lacks seed, setup and moves, unlike the runner failure path (AC-14).
**Why it matters**: A render crash is the harder one to reproduce. The runner is already disposed when the boundary shows.
**Suggested fix**: Stash the last `runner.replay()` (seed and setup, small) in a module variable or breadcrumb the seed at start, and attach it here.

### 🟡 Hand store write happens before batch listeners, `src/match/runner.ts:322`, `src/render/table/Hand.tsx:60`
**Problem**: `HandCard` reads `timeline.arrivalFor` once on mount. That only works because `store.setState` (which schedules the React render) runs before `ingest`, and React renders after the synchronous publish returns.
**Why it matters**: An implicit ordering contract; a change to batching or notifying listeners first would silently drop arrival animations. There is no comment at the publish site.
**Suggested fix**: Comment the contract at `publish`, or notify listeners before the store write.

### 🟡 Untested glue: lifecycle, runner hook, Sentry payload, callouts, crash screen
**Problem**: No tests for `useMatchLifecycle` (back button, AppState pause, keep awake), `useMatchRunner` (dispose on unmount, param change), `reportMatchError` shape, `Callouts` timing or `MatchCrashScreen`. The runner, params, budget, timeline, hand and screen flow are well covered.
**Why it matters**: These hold branching logic (back during over or error goes home; unmount cleanup) that the Maestro run will catch late.
**Suggested fix**: Add small tests for the back handler branches, AppState pause, dispose on unmount, and a mocked-Sentry assertion on the context and attachment.

### 🟡 Dev StrictMode could drop the deal batch, `src/render/table/Table.tsx:25`
**Problem**: Low confidence, only if StrictMode is on. Child effects subscribe, the screen starts the runner (deal batch published), then StrictMode's simulated cleanup runs `timeline.dispose()` and re-subscribes while `start()` is a no-op.
**Why it matters**: A dev only missing deal animation, and the Hand would key off generation -1 until the next batch.
**Suggested fix**: Confirm StrictMode is off in this app, or make `start()` idempotent but re-emit the last batch on subscribe.

## Nits
- ⚪ `src/match/events.ts:27`, `immediate` is set by the runner but no consumer reads it; drop it or use it in the timeline.
- ⚪ `src/match/runner.ts:605`, `start()` after `dispose()` creates a session on a disposed runner; guard with a `disposed` flag.
- ⚪ `src/match/runner.ts:506`, `held.cardId as CardId` cast; make `heldTap` a discriminated union.
- ⚪ `src/app/match.tsx:20`, the `key` string concat is redundant, since a changed runner already remounts the screen.
- ⚪ `e2e/match.yaml:10`, the default `appId` and scheme are hard coded to the dev variant; fine, but note the env override in the spec.

## Strengths
- Runner timing is thorough: active time with a pause offset, generation guards on every timer, `catchUp` then `pumpTicks` before any move so a late timer never gets a move rejected, and a clean freeze and single report on failure.
- Fairness is enforced at the boundary (seat 0 view only, `cardDrawn` filtered, peek null in production), and deep link params are strictly validated with safe fallbacks.
- Sentry context is minimal and non personal (seed, setup, engine version, move list), reported once, with `sendDefaultPii` off.
- Strong tests: a rematch race with ignored clears, JS stall pump, pause, fast-check style seed sweeps for the bots, and a full screen flow.

## Test coverage
Runner (held tap, grace window, pause, stalls, failure, rematch), params, budget, bots, timeline, layout, hand, HUD, panels and the screen flow are covered. Not covered: `useMatchLifecycle`, `useMatchRunner`, `reportMatchError`, `Callouts`, `MatchCrashScreen` (see the Minor item). Owed device checks in verify.md (deep links, Sentry receipt, Reduce Motion, VoiceOver) are not counted as findings.
