# Review, feat/tutorial (deeper pass), 2026-12-07

**Reviewed by**: Claude Sonnet 5.5 (author on a different model)
**Scope**: commit range db308bb..019f938 (merged via feat/settings, PR #8, reviewed after the fact), gap filling pass after docs/reviews/2026-12-06-feat-settings.md whose findings are not repeated, docs/.agent-cache ignored. 78 files, about 5.5k lines.
**Verdict**: Blocked

Tests were not run in this pass (no node_modules). One check was cut short: I did not confirm the `twin-glow-<id>` testID that `e2e/tutorial-replay.yaml:62` waits for.

## Summary
This pass traced every drill step against the gate, the director and the engine rules, and read every test file in the range. The drill content, deal, hold and gate are sound on the main path. Two soft locks remain: the Slam accessibility action cannot finish slam scene A, and a slow pass on the bomb drill can blow the bomb on Nova, which is neither a goal nor a fail. Both are still present at HEAD (1ab3534). Since 019f938 only a one-shot `ended` guard (director.ts) and a spotlight unmount fix were added. The prior review's findings were fixed there and are not repeated.

## Blockers

### 🔴 Slam accessibility action never completes the claim step, `src/match/tutorial/drills/slam.ts:51-52`
**Problem**: Scene A step `claim` allows `slam: true` but its goal is `{ input: 'card' }`. The gate reports the accessibility action as input `'slam'` (`gate.ts:112-118`). `director.passed` completes only when `goal.input === input` (`director.ts:254`), so `'slam'` releases the hold (`director.ts:252`) and does not complete the step. The runner then claims and wins. `slamWon` arrives while the current step is still `claim`, whose goal is an input, so it is never matched. The step `won` is never reached. No fail event exists for scene A. Allow now holds only a card that has left the hand, and further Slam presses do nothing.
**Why it matters**: A screen reader user can never finish the Slams drill. On a first run it is the third drill, so they can only Skip and lose the clock and bomb lessons. AC-16 says every drill is finishable on a screen reader. The headless suite claims to prove this but only ever performs `{ tap }` for this step (`slam.ts:54`, `headless.ts:113,119`), so it passes.
**Suggested fix**: Let `passed` treat `'slam'` as satisfying a `{ input: 'card' }` goal (or add a `slam` input goal and list it in this step). Add a headless case that performs `{ slam: true }` in scene A, on and off a screen reader.

## Major

### 🟠 Bomb blowing on Nova is neither goal nor fail, `src/match/tutorial/drills/bomb.ts:61-78`
**Problem**: Fail is `bombExploded` with `holder === 0` (`bomb.ts:75`), goal is `holder === 2` (`bomb.ts:67`). The fuse is 8000 ms from the release of `on-you` and is never reset on a pass (`engine/rules/bomb.ts:43-47`). If you pass the bomb in roughly the last 0.8 s of the fuse, Nova holds it when it blows (`bombExploded` holder 1). Nova draws 4, the bomb is gone, and `nova-pass` waits forever for a `bombPassed` from Nova. Every step from there blocks all input (`allow: {}`).
**Why it matters**: A slow first-time reader, who needs time to find a playable card, can hit this. The scene hangs until Skip or Leave. Nothing in the timed-fail test covers it, because the test idles at `pass` and so only blows on seat 0.
**Suggested fix**: Add `bombExploded` with `holder === 1` to the scene's fail events (the fail line already fits), or widen the fail predicate to any holder other than 2. Add a headless pass that acts at about 7.5 s.

## Minor

### 🟡 Spotlight names a card that does not play, `src/match/tutorial/drills/bomb.ts:12-17,55`
**Problem**: The `pass` step spotlights `[A6, C4, A9]` as "the three cards that play". Pixel's Bomb is the top card, and the colour stays `a`. `matches` is colour or equal face (`engine/rules/classic.ts:17-21`), so C4 (colour c, face 4) gives `NO_MATCH`. Only A6 and A9 play. D2 is in `allow` and does not play either. A player who taps the highlighted C4 gets an engine rejection and no progress.
**Suggested fix**: Replace C4 with a second colour-`a` card and spotlight exactly the playable ones. Add a headless check that each spotlit card is legal.

### 🟡 Skip is offered where it does nothing, `src/ui/tutorial/SkipTutorial.tsx:24`, `src/match/tutorial/director.ts:397`, `src/ui/tutorial/TutorialScreen.tsx:37-40`
**Problem**: The Skip control shows while the panel is `fail` (`open` includes it), but `director.skip()` returns unless the panel is `none`. The pause overlay's "Skip tutorial" calls `director.skip()` then `runner.resume()`. If skip is a no-op (fail line, drill done card) the overlay closes and nothing opens.
**Suggested fix**: Hide Skip during `fail`, and make the pause path open the confirm after the fail restarts, or disable the pause row then.

### 🟡 Keep learning drops the screen reader hold, `src/match/tutorial/director.ts:412`
**Problem**: `cancelSkip` calls `setHold(stepHold())`, which is the step's static `hold`. Slam scene B's `real-speed` step has `hold: false` and relies on the event driven screen reader hold (`director.ts:203`). Opening Skip while that hold is on, then Keep learning, releases it. The real speed window then runs, and the scene can fail.
**Why it matters**: This breaks AC-16's "no timed tap is ever required". It is a retry, not a lock.
**Suggested fix**: Remember the screen reader hold in a flag and keep it in `cancelSkip`.

### 🟡 Gate reports a pass even when the runner ignored the input, `src/match/tutorial/gate.ts:54-55`
**Problem**: `control.passed` runs after `forward()` whatever the runner did. `tapBlitz` arms only when lit (`runner.ts` tapBlitz), `tapCard` returns on `spannedPause`, and `firePower` returns off turn. For the input goals (`basics` `blitz`, `slam` `claim`) the step completes and the hold is released with no effect. A missed arm would leave `second-last` waiting for a `blitzCalled` that never comes.
**Suggested fix**: Judge input goals by an observable result (the store's `blitzArmed`, `slam.mine === 'claimed'`), or accept the gap and document it.

### 🟡 Panels can be closed or overwritten by timers, `director.ts:282-291`, `director.ts:420-427`
**Problem**: `startScene` always sets `panel: 'none'`. If the skip confirm is opened while the last step's display timer is pending, the timer ends the scene about a second later and the panel closes under the player. `cancelSkip` in that window also releases the hold. `skipDrill` does not call `clearFail()`, so an error during the 1500 ms fail window lets the restart timer replace the drill done card.
**Suggested fix**: Have `show` and `startScene` respect an open skip panel, and clear the fail timer in `skipDrill`.

### 🟡 Test gaps and weak assertions
- `headless.ts:113,119`: the scripted human never uses the `slam` input. This is why the blocker passes.
- `h.announced` (`headless.ts:96`) is never asserted anywhere. Announcing each line, nudge, fail line and done line (AC-16) is untested. `focusTarget` and the `Spotlight` effect (focus, cross fade, measure) are never rendered, since Skia is mocked to `{}` (`spotlight.test.tsx:28`). `TutorialScreen` is stubbed in `tutorialRoute.test.tsx:30`, so Skip, the confirm panel, pause skip, the error panel and Leave are not tested wired to a real director.
- `drills.test.ts:81`: `expect(onHold).toBe(true)` is vacuous, because `endDrill` always holds (`director.ts:328`). The retry assertion beside it is the real check.
- `drills.test.ts:77-84`: the screen reader path covers only the slam drill, with taps. Clock and bomb on the relaxed clock are untested.
- `deal.test.ts:148`: every validation case asserts only `toThrow(RangeError)`, so a case can pass for the wrong reason. The "leaves at least 1 card" boundary has no passing case at exactly 1.
- `runnerDrill.test.ts`: no case for `hold(true)` while paused, and none for the same-turn `drillWait` re-ask.
- `tutorialStore.test.ts`: `migrate` and `merge` are not exercised through `persist`, only `sanitizeProgress`.
- `tutorialRoute.test.tsx:82-89`: Leave is tested only with history, not the `replace('/')` path.

## Nits
- ⚪ `src/ui/tutorial/CoachBubble.tsx:71`, a live region on the line plus `announce()` in the director can speak each line twice on Android.
- ⚪ `src/ui/match/BombToken.tsx:372-380`, the token is hidden from accessibility, so `focusTarget('bomb-token')` has nothing to focus on a screen reader.
- ⚪ `src/render/table/Hand.tsx:90`, the new import sits after the relative imports.
- ⚪ `src/match/tutorial/__tests__/basics.test.ts:39`, the title "no hidden timers" claims more than the body checks.

## Strengths
- The gate is a thin, well tested proxy. The `...runner` spread keeps the session methods straight through, and the per-input shake and nudge rules match AC-6.
- The chains, clock and basics scripts trace cleanly against the engine, including the hand counts that avoid a 1 card BLITZ! window and the Wild before the draw.
- The hold arithmetic (`frozenAt`, `rawActive`, pause and hold overlaps) is consistent, and `runnerDrill.test.ts` covers the orderings.
- `deal` validation is thorough and `createMatch` without a deal is unchanged, with a determinism test.
- The `tutorialStore` sanitizer follows the project's migrate and merge rule, and its invariants are tested.

## Test coverage
Strong on the engine deal, scripted bots, runner hold, gate, store and the happy path of every drill. The headless suite also checks the timed fail paths restart identically. It misses every input the gate allows that the `do` list does not use (the Slam action), every scene ending event that is not named as goal or fail (a blast on Nova), accessibility announce and focus, and the real `TutorialScreen` wiring. Not run in this pass.
