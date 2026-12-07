# Review, feat/profile-xp-unlocks, 2026-12-07

**Reviewed by**: Sonnet 5.5 (author on Sonnet 5.5)
**Scope**: 113 files (about 103 excluding lock files), branch vs main
**Verdict**: Approve with nits

## Summary
Adds the local profile record, the pure XP curve and unlock track, the runner award at `matchOver`, the reveal UI, the Home badge, the Profile screen and locker, the picker locks, and six baked art looks. The code follows spec 0015 and the AGENTS.md rules: engine purity, import direction, sanitize from both `migrate` and `merge`, one write per award, award guarded per session. No blockers or majors found. The Value sourcing table matches the code. The notes below are small robustness and consistency points.

## Minor
### 🟡 Locker Equip is two store writes, `src/ui/profile/Locker.tsx` (Equip `onPress`)
**Problem**: Equip calls `equip('cardBack', ...)` then `equip('table', ...)`. AC-12 says Equip saves both slots at once.
**Why it matters**: Two `set` calls mean two persisted writes and two renders. A fault or kill between them leaves half a look saved.
**Suggested fix**: Add one store action that sets both slots in one `set` (owned checked for each), and call it here.

### 🟡 Award side effect runs inside the state batch, `src/match/runner.ts:767`
**Problem**: `awardOnce` (which calls `profile.awardMatch`, which calls Sentry `addBreadcrumb`) runs while the batch handler builds `result`. The award guard is set before the call, so a throw leaves the session marked `awarded` with no `result` or award.
**Why it matters**: Storage faults are swallowed by `kvStorage`, but `addBreadcrumb` and the Sentry SDK are not guarded here. A throw would lose both the result panel and the XP for that match.
**Suggested fix**: Wrap the `awardMatch` call in try/catch (report through `reportMatchError`, return null), or set the guard only after the call succeeds.

### 🟡 Locker preview state is seeded once, `src/ui/profile/Locker.tsx` (`useState(equipped...)`)
**Problem**: `back` and `table` preview state copy `equipped` at mount and never re-sync.
**Why it matters**: If `equipped` changes while the screen is up (an unlock card Equip, or a dev level step that resets an unowned equipped item), the mini table and tile highlights show stale previews, and "Equipped" can disagree with the preview.
**Suggested fix**: Re-seed the preview when `equipped` changes, or key `Locker` on the equipped pair.

### 🟡 Result panel reads difficulty from the live store, `src/ui/match/ResultPanel.tsx:62`
**Problem**: `multiplierLabel(award.multiplier, difficulty)` takes the difficulty from `matchStore.difficulty`, while the award used the session's `setup.difficulty`.
**Why it matters**: The two should match, but the label depends on two sources. If they ever differ, the label names the wrong tier.
**Suggested fix**: Derive the label from `award.multiplier` alone (1.25 and 1.5 map to Normal and Hard), or store the difficulty in `AwardResult`.

## Nits
- ⚪ `src/match/progression.ts:39`, the CURVE comment says "Retuned 2026-12-06"; the spec records 2026-12-07.
- ⚪ `scripts/bake-art.mjs:68`, the font-family guard only sees `font-family="..."` attributes, not `style="font-family:..."` or CSS; a stray family would fall back silently.
- ⚪ `src/ui/progress/useAwardReveal.ts`, under Reduce Motion a multi level award plays the level up cue once; fine, but the spec says "on each Level N!" so a comment would help.

## Strengths
- The award path is clean: one guarded award per session, one store write, plain JSON result, drills and early exits award nothing, and the pool in `setup.pool` keeps replays exact.
- `sanitizeProfile` repairs each field alone, including the track gap, and the pure `applyMatchAward` / `applyTutorialAward` / `applyDevLevel` make the store easy to test.
- Locked states are never color alone (word plus lock icon plus `accessibilityState.disabled`), and every control has a testID and role.
- The curve proof, runner, store, reveal and Home/picker suites cover the spec's critical scenarios.

## Test coverage
Good. Covered: curve and rounding, sanitize, store round trip, award once / Rematch / early leave / drill, locked pick and pool replay, tutorial grant once, badge, picker, dev tools, reveal timeline, unlock cards, art layers, and the AC-17 simulation. Gaps: no test that Equip in the locker is atomic (it is not), and no test for the award path when `awardMatch` throws. `tsc --noEmit` was clean and Jest (arena suites skipped) passed: 121 suites, 1627 tests.
