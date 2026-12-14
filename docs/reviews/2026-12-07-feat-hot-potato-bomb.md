# Review, feat/hot-potato-bomb, 2026-12-07

**Reviewed by**: Claude Sonnet 5.5 (author on a different model)
**Scope**: 67 files, commit range da22117..c5113a6 (PR #7, already merged, reviewed after the fact), docs/.agent-cache ignored. Line numbers are as of c5113a6. "At HEAD" means main at 1ab3534 in the review worktree.
**Verdict**: Changes requested

## Summary
Builds the Hot Potato Bomb end to end: engine rules (`lightOrPass`, `timeBomb`, `blast`, fuse bounds check, `fuseMs` in the view, ENGINE_VERSION 6), bot terms and the `planTurn` think-order helper shared by runner and arena, runner beats and relaxed fuse, and the table UI (token, heat glow, flight, blast, callouts, spoken lines, result line). The engine and bot work is tight, follows the spec closely and keeps engine purity and import direction. The headline problem is the Maestro proof (AC-16): the flow asserts testIDs that the accessibility tree cannot expose, so it cannot pass on a device as written. Tests were not run in this pass (no node_modules in the review worktree); coverage is judged by reading.

## Major
### 🟠 e2e/bomb.yaml asserts testIDs that are hidden from the accessibility tree, `e2e/bomb.yaml:27-40` (and `src/ui/match/BombToken.tsx:371-380`, `src/ui/PlayerChip.tsx:383-392`)
**Problem**: The flow waits on `bomb-token-0` and `bomb-digits`, and asserts `bomb-token` is gone. `bomb-token-0` is rendered with `accessibilityElementsHidden` and `importantForAccessibility="no-hide-descendants"`, so it and its descendants (`bomb-token`, `bomb-digits`) are removed from the tree Maestro reads on both platforms. Separately, the token is a child of the chip View, which is `accessible` (an accessibility element), so on iOS its children are not exposed individually even without the explicit hide. `clock.yaml` works because `clock-bar` and `clock-digits` sit outside any accessible or hidden container; the bomb flow copied its shape without that property. `callout-boom` and the chip label text are fine.
**Why it matters**: `extendedWaitUntil visible: bomb-token-0` will time out at 10 s, so AC-16 can never go green. Worse, `assertNotVisible: bomb-token` is vacuously true, so even a partial rewrite would not prove the token left. The verify.md checkbox for the dev build run is still unticked, so the gap is honestly recorded, but the proof as written is unusable.
**Suggested fix**: Choose reachable anchors. Either expose a non-hidden marker outside the accessible chip (a sibling overlay with a testID for the token and the digits, hidden only from VoiceOver by role, not by `no-hide-descendants`), or assert on the chip label ("holding the bomb" is already in `player-chip-0`'s label via `chipLabel`) and on `callout-boom`. Digits can be checked through a reachable node, or dropped from the flow and left to the unit tests. Replace the `assertNotVisible` with a label check that the chip no longer says "holding the bomb". Run it once on a dev build or simulator before relying on it.
**At HEAD**: still present. `e2e/bomb.yaml` is unchanged and BombToken still hides the token (HEAD only adds spotlight refs).

## Minor
### 🟡 Drag hold can leak its counter and a stale snapshot, `src/render/table/Hand.tsx:427-449, 195-201`
**Problem**: `onDragEnd` only runs from `onFinalize` of a mounted `HandCard` (or the hand's pan). If a flick plays the card and the card unmounts before its `onFinalize` reaches JS, `drags.current` stays at 1 and `dragHold` keeps the old hand. `holding` then reads false (the played card left), so the symptom is hidden, but the next drag sees `drags.current === 2` and never calls `setDragHold`, so AC-7's hold silently stops working for the rest of the match. Because card ids are unique and a reshuffle can bring the played card back into your hand, the stale snapshot could later become valid again and hide freshly drawn cards.
**Why it matters**: Low frequency (needs a blast during a drag after such a leak) but the failure is quiet and permanent. I could not confirm the unmount ordering without a device, so this is a risk, not a proven bug.
**Suggested fix**: Reset `drags.current` and `dragHold` when the hold stops applying (when `holding` turns false), or key the counter to the gesture rather than counting.
**At HEAD**: likely still present (Hand.tsx changed by 9 lines since, none touching this logic).

### 🟡 Spec and scope left in progress at merge, `docs/specs/0011-hot-potato-bomb/index.md:4`, `docs/specs/0011-hot-potato-bomb/verify.md:38-97`
**Problem**: The spec is "In Progress", the scope item is "in-progress", and about 30 verify.md manual checks plus AC-16, AC-17 and AC-18 (Maestro run, jank, playtest, impeccable critique) are unticked, yet the feature is merged.
**Why it matters**: Real-device behaviour (flight, pulse, shake, VoiceOver lines, jank under 1%) is unproven, and the fuse defaults are meant to come from the AC-18 playtest only.
**Suggested fix**: Run the verify pass on the dev build, tick or file the results, and move the status once done.

## Nits
- ⚪ `src/engine/rules/bomb.ts:58`, `blast` fires only on `explodesAt === ctx.at`; a tick applied later than the deadline would skip the blast while `nextDeadline` stays in the past. Same convention as other deadlines and the runner ticks at each deadline, so only a note.
- ⚪ `src/ui/match/BombToken.tsx:370`, an empty absolute-fill View exists only to measure the chip; a short comment on the layout hook (not just the file header) would help.
- ⚪ `src/ui/PlayerChip.tsx:284`, `seatId` parsing of the testID is now shared by the clock ring and the token; a small helper would stop the regex drifting.
- ⚪ `src/render/effects/BombFlight.tsx:122`, `bombFlight` holds a single slot, so two overlapping flights (pass landing within 350 ms of another) leave only the latest receiver's token hidden. Not reachable in normal play.

## Strengths
- The engine rule is small and exact: `lightOrPass` runs after `beginTurn` so frozen seats and skips steer the bomb, `bombLit` and `bombPassed` are always the last event, no RNG is drawn on a match-ending play, and `timeBomb` never resets a burning fuse.
- `planTurn` is one helper used by both the runner and the arena, so the changed think order for a bomb holder cannot drift between simulation and play; bot scoring changes draw no RNG and leave non-bomb scores identical.
- `runTick` now schedules a settle only when the stage actually moved into `awaitingSettle`, so a blast beside play never steals or duplicates a settle. The change is commented and covered by `runnerBomb.test.ts`.
- `warnedFor`, `useTimeLeft` and the pure fuse helpers keep frame work in worklets and React state out of frames, as AGENTS.md requires; the accessibility story (doubled relaxed fuse, polite lines, Reduce Motion fallbacks) is complete.
- Tokens, DESIGN.md and layout boxes are added together with a layout test.

## Test coverage
Configured (jest, fast-check, RNTL, Maestro). Not run in this pass. By reading, coverage is strong: `engine/__tests__/bomb.test.ts` (552 lines) covers lighting, passing through Skip and Reverse, chains, lit-while-lit, slam passes, blasts across stages, and the createMatch bounds; `bots/__tests__/bomb.test.ts` and the arena suites cover the bomb terms and the 20% target; `runnerBomb.test.ts`, `arenaParity.test.ts`, `bombFx.test.tsx`, `bombFeel.test.tsx`, `bombLayout.test.ts` and `handBombHold.test.tsx` cover the runner, UI and layout. The gaps are the Maestro flow (cannot pass as written, see Major) and the drag hold's unmount-before-finalize path.
