# Review, feat/combo-chains-blitz-meter, 2026-12-03

**Reviewed by**: Sonnet 5.5 (author on Opus)
**Scope**: about 95 files, branch vs main (depth on spec 0007; spec 0006 Home work is covered by docs/reviews/2026-12-03-feat-home-match-setup.md and not repeated)
**Verdict**: Approve with nits

## Summary
This branch turns on the chains and meter twists in the engine, adds the Classic or Blitz mode, a precomputed ChainMap that the hand's slide walks on the UI thread, staggered chain flights, escalating feedback, rival pips, accessibility chain actions, and bot chain candidates with scoring. I traced the engine rules, the map walk, the runner, the slide gesture, the budget and timeline math, and the bot candidate order against the spec. I found no blockers and no majors. The open items are a visual gap in chain flights, a narrow stale state race in the slide, and a few small efficiency and clarity points.

## Minor
### 🟡 Chain cards vanish from the hand before they fly, `src/render/table/timeline.ts:243` (with `src/render/table/Flights.tsx:28`)
**Problem**: For your own chain, the hand removes every played card the moment the view publishes. Flights for cards 2 to n now start `90 × k` ms later, and `Flights.tsx` keeps a flight invisible until its progress is above 0 (`visibleAtStart` is false when `delay > 0`). So card k is missing from both the hand and the air for up to 270 ms (4 cards), then pops in at its old slot and flies.
**Why it matters**: A single card has delay 0, so it never showed this. On a chain the stagger can read as cards blinking out and back in, which works against the "slide and throw" feel. I could not confirm this on a device, so it may be hidden by the first card's motion.
**Suggested fix**: Keep a delayed flight visible at its origin until its start (visible from the first frame, only the motion waits), or hold the hand card until its flight starts. Check it on the iPhone with a 4 card chain.

### 🟡 A late `setChain` can stamp an old chain with the new key, `src/render/table/Hand.tsx:336`
**Problem**: `setChain` stamps the state with `keyRef.current`, which is only updated in an effect after the render. The cdd91d0 fix drops a chain from an earlier key at render time, which is right. But a `scheduleOnRN(setChain, next)` queued by the worklet just before the key changed can run after the effect has moved `keyRef` on. It then saves the old chain ids under the new key, so the chain shows again (the same class of bug cdd91d0 fixed for pause then resume).
**Why it matters**: The window is narrow (a view change or pause during a slide), and a lift is blocked by `dead`, so nothing is played. The visible effect is stuck `selected` cards and a wrong accessibility action list until the next key change.
**Suggested fix**: Capture the key when the slide begins (pass it into the worklet through a shared value or the `scheduleOnRN` arguments) and have `setChain` ignore calls whose key is no longer current. Alternatively drop ids that are not all in the current hand.

### 🟡 Chain stamp is taken when the lift reaches JS, `src/render/table/Hand.tsx:338`
**Problem**: `onLift` uses `performance.now()` on the JS thread after `scheduleOnRN`. Spec 0007 AC-7 says the chain is stamped at the lift as in spec 0004 AC-16, and a tap is stamped the same way on JS, so this matches the existing rule. But the UI to JS hop now sits between the finger and the stamp for every chain.
**Why it matters**: Near a turn deadline or a BLITZ! window the stamp can land a few ms late. Low risk today because the clock twist is not built.
**Suggested fix**: Read the time in the worklet at lift (`performance.now()` is available there) and pass it in, if the clocks share an origin. Otherwise note it for #11.

### 🟡 Bot candidates are built twice per turn and `legalPlays` runs repeatedly, `src/bots/policy.ts:105` and `src/bots/policy.ts:396`
**Problem**: `chainCandidates` calls `legalPlays(v)` twice and `chainNext` (which calls `legalPlays` again) at every walk step. `candidates(v, skill)` then runs once in the policy and again in `botThinkMs`, and a third time in the arena counter.
**Why it matters**: Cost is small for normal hands, but Hard has no cap, so a large hand after a penalty pile does O(n²) to O(n³) work on the JS thread at the bot's turn. It also lengthens the arena suites.
**Suggested fix**: Compute `playable` once and reuse it in `chainCandidates`, and let `botThinkMs` take the count from the decision instead of recomputing, if the RNG order allows it.

### 🟡 Chains of Skips wrap onto the player, `src/engine/rules/classic.ts:131`
**Problem**: `k` Skips emit `turnSkipped` for `seatAfter(s, seat, 1..k)` and move to `seatAfter(skipped + 1)`. When `k` reaches the seat count this wraps. With 3 seats, 2 Skips return the turn to the player and 3 Skips pass it to the next seat, so a longer set can be worse than a shorter one. With 2 seats, 2 Skips emit `turnSkipped` for the player's own seat.
**Why it matters**: It follows spec 0002 AC-19 ("k Skips skip k seats") literally, so this is not a code defect. It is a rule oddity that bots and players will hit, and the callout will name the player's own seat.
**Suggested fix**: Decide whether to cap skipped seats at `seats − 1` in the spec and engine, or accept it and note it for the playtest. Bots do not avoid it, since scoring rewards `actionSet` regardless.

## Nits
- ⚪ `src/ui/theme/tokens.ts:121`, `chain.stagger` repeats `CHAIN_STAGGER_MS`. A test pins them equal, which is enough, but `chainFx.ts` could import the budget value and drop the second source.
- ⚪ `src/ui/match/chainFx.ts:100`, `meterGlow` is a module level store that is never reset between matches. Components ignore the key on mount, so it is harmless, but a reset in `ChainFeedback` on a new generation would be tidier.
- ⚪ `src/render/table/Hand.tsx:410`, chain actions are still offered while the match is paused. The overlay covers the table, and `runner.playChain` is ignored when paused, so it is safe, but the starter actions could be gated on `!paused`.
- ⚪ `src/ui/PlayerChip.tsx:150`, every lit pip mounts its own glow layer (up to 5 per rival, 3 rivals). One glow on the strip would do the same job with fewer views.
- ⚪ `src/match/chainMap.ts:56`, `linksFor` classifies by face arithmetic that duplicates the run rule in the engine. The agreement test covers it, but a comment saying the engine stays the judge would help the next reader.

## Strengths
- Hints and rules share one function: `chainNext` and `apply` both use `isChainShape`, and the golden Classic replay plus `ENGINE_VERSION` bump make the Classic invariant checkable.
- The slide runs on the UI thread from the ChainMap alone (`nextFromMap`, `slideStep`, `cardAt` are worklets), with only discrete states and the finished play crossing to JS. Cancel is measured from the lowest row, so back row to front row never cancels.
- The ChainMap is built only from your own view, so it leaks nothing, and `render/` and `ui/` never import `bots/` or call `chainNext`. Import direction and engine purity hold.
- Bot chain candidates reuse `chainNext` with no copied run or set rules, and the single card score keeps its float order, so Classic stays bit for bit the same.
- The budget and timeline math scales the stagger with batch compression, so the feedback stays inside the flight budget and adds no settle time.
- Strong tests: map agreement, runner chain flows, slide and chain feel in the hand, timeline stagger, meter, arena margins and a Maestro flow.

## Test coverage
Coverage is good for the new logic: engine chain and meter rules (`chains.test`, `meter.test`, `simulate.test`, golden replay), `chainMap` agreement, runner `playChain` and BLITZ! arming, hand slide and chain feel, timeline stagger, chain feedback tiers, and the arena suites. Gaps: no test for the late `setChain` race in `Hand.tsx`, none for the invisible gap in delayed own flights (a device check), and no test that accessibility chain actions are offered or not while paused.
