# Review, feat/shot-clock, 2026-12-04

**Reviewed by**: Sonnet 5.5 (author on a different model)
**Scope**: 45 files, branch vs main (uncommitted verify.md ticks and docs/.agent-cache ignored)
**Verdict**: Approve with nits

## Summary
Builds the Shot Clock end to end: the engine slot (deadline at settle, tick step 4, both stages, stack and shield), the `createMatch` guard, simulate idling, arena failure on any timeout, the runner's late-timer yield, dropped late taps, relaxed screen reader clock and breadcrumb, then the ring, bar, digits, callouts and result line. The engine and runner logic traces correctly against spec 0010 (tick ordering, deadline clearing by any turn ending move, pause/re-arm, yield cannot be double-run or survive a pause). I found no blockers or majors; the remaining issues are small fidelity gaps and observability inaccuracies.

## Minor
### 🟡 Breadcrumb `lateMs`/`yielded` can be stale when the timeout is not run by the deadline timer, `src/match/runner.ts:673`
**Problem**: `runTick` copies `s.deadlineFire` into the crumb for any human timeout. `deadlineFire` is only written by `onDeadlineTimer`. When the timeout is run by `catchUp` from a tap, settle or bot timer (a stalled phone where another timer or a tap arrives first), `deadlineFire` still holds the reset value `{0, false}`, so the crumb says "on time, no yield" for a stall.
**Why it matters**: AC-15's purpose is deciding whether stalls cause unfair timeouts; these cases are the ones that matter and they read as clean.
**Suggested fix**: Record in the crumb whether the deadline timer ran it (or compute lateMs from `deps.clock()` against the timer's `wallTargetMs` in `runTick`), so catch-up timeouts are distinguishable.

### 🟡 "3 seconds" announcement reads the live screen reader flag, not the session's, `src/ui/match/ShotClock.tsx:237`
**Problem**: AC-7 says a mid-match change alters nothing in that match, but `announceWarning` checks `screenReaderOn()` at the crossing. VoiceOver turned on mid match announces on a 6 s clock; turned off mid match, a relaxed match goes silent.
**Why it matters**: Minor inconsistency with the fixed-for-the-match rule; the announcement should follow what the match was built for.
**Suggested fix**: Derive it from the ruleset (`rules.turnMs` is the relaxed value) or a session flag exposed in the store, rather than the live flag.

### 🟡 Screen reader flag is false until its first async answer, `src/services/screenReader.ts:22`
**Problem**: `isScreenReaderEnabled()` resolves after `watchScreenReader()`; a match started before that (deep link into a match, fast cold start) gets the standard clock for the whole session. Also, a `screenReaderChanged` event that lands before the promise resolves can be overwritten by the older promise value.
**Why it matters**: The relaxed clock is an accessibility floor; losing it silently on cold start is the worst case for that user.
**Suggested fix**: Ignore the promise result if a change event already set the value, and consider making the first session start wait on (or re-read) the answer for deep-linked matches.

### 🟡 Digits mount through React state, so the first digit's pop is late, `src/ui/match/ShotClock.tsx:299`
**Problem**: `urgentShown` flips via `scheduleOnRN` after the first urgent frame. The digit "3" mounts a few frames after urgency starts, and `Digit` computes its pop from `left`, so the pop is partly or wholly elapsed. For a 3 s drawn decision (urgent from the start) the first beat of the pop is likely lost.
**Why it matters**: Cosmetic, but it is the headline warning moment. (The mount is once per deadline, so not a frame-driving state violation.)
**Suggested fix**: Mount the digits with the bar and let opacity alone hide them, or key the pop to the mount time.

## Nits
- ⚪ `src/ui/match/ShotClock.tsx:146`, at `left = 0` the calm stroke is the "on" one with round caps and a fully shifted dash; a cap dot may show for the last frame before the timeout. Hide at `ms <= 0`.
- ⚪ `src/engine/create.ts:64`, the `turnMs`/`drawDecisionMs > slamWindowMs` check also throws with the clock off (matches the spec text, but it makes unrelated Classic overrides fail); worth a one line comment saying so.
- ⚪ `src/render/table/layout.ts:92`, `CLOCK_BAR` uses fixed table coordinates; the spec asks for "inside the safe area insets", which relies on the table frame already being inset. Confirm on a notched device (user confirmed on iPhone).
- ⚪ Spec 0010 Status is still "In Progress" and the AC-18 playtest verdict (Follow-up) is unrecorded.

## Strengths
- Engine rule is small and exactly as specified: tick order, null-deadline invariants (every turn ending path resets via `beginTurn`/`firePower`), shield/stack handling reuses the normal take path, and the simulate idle roll only draws RNG with the clock on so Classic seeds are unchanged.
- Runner race handling is careful: single yield per arm, `armDeadline` leaves a pending yield alone, pause clears the yield handle, re-arm resets fire stats, and late taps are dropped silently with a counted breadcrumb.
- One shared `activeClock` worklet feeds slam ring, chip ring and bar; engine purity and import direction rules are respected.

## Test coverage
Strong. Engine scenario tests (339 lines) cover both stages, stack, shield, same-`at` ordering and the setup error; arena/parity suites pin `shotClock` with a failing-on-timeout harness; `runnerClock.test` covers the yield (late fire, in-time tap, post-timeout drops, pause during yield), pause freeze, relaxed clock replay, result line and crumb contents; `shotClock.test` covers the UI. Gaps: no test for a timeout run by `catchUp` rather than the deadline timer (the stale crumb case above), and no test that the "3 seconds" announcement follows the session rather than the live flag.
