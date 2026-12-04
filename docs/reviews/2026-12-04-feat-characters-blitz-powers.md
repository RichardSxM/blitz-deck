# Review, feat/characters-blitz-powers, 2026-12-04

**Reviewed by**: Sonnet 5.5 (fresh reviewer; author model not stated)
**Scope**: 93 files (about 92 plus spec 0008 docs), branch vs main, limited to this feature's commits (merge base 6e2c473, exclusive)
**Verdict**: Approve with nits

## Summary
You added four characters and their Blitz Powers (Freeze, Wildfire, Steal, Shield) as an engine registry, a seeded character resolver, a scored bot fire step, and the aim mode, banner, effects and status overlays on the table. I traced the engine paths that are easy to get wrong (freeze skip inside `beginTurn`, shield countdown on turn leave and on Block skip, bounce chains into frozen or shielded seats, going out on a stack never bouncing, Wildfire floor and discard splice) and found them correct against the spec. No blockers or majors. What is left is a few feedback gaps, one known test gap, and small tidy ups.

## Minor
### 🟡 A rejected fire has no visible feedback, `src/match/runner.ts:920`
**Problem**: The runner shakes `'meter'` when the engine rejects a fire, but nothing listens for it. `Hand.tsx:292` only takes numeric card ids and `Piles.tsx:71` only handles the draw pile. Also, aim mode is cancelled before the move is sent (`FireControl.tsx:766`, `Opponents.tsx:301`), so a dropped or rejected fire leaves you out of aim mode with a full meter and no explanation.
**Why it matters**: The spec's API table promises a meter shake plus a breadcrumb. The breadcrumb exists, the shake does not. It is rare (a race with a turn change), but when it happens the tap looks ignored.
**Suggested fix**: Have `FireControl` subscribe to `runner.onShake` for `'meter'` and shake the meter row. Or drop `'meter'` from the type and the call if you decide not to show it.

### 🟡 AC-25 "a Bomb card is never burnable" has no direct test, `src/engine/rules/powers/wildfire.ts:523`
**Problem**: It holds today only because Bomb (and Prism) cards have `color: null`, so the color match in `burnable` never selects them. No test asserts it.
**Why it matters**: A later change to bomb card data could make Bomb burnable with no failing test. The spec defers the full bomb tests to #12, but this one needs no bomb slot.
**Suggested fix**: Add a small Wildfire test with a Bomb, Prism and Prism +4 in hand and assert none appear in `powerCards` and a fire naming one returns `BAD_POWER_ARGS`.

### 🟡 Circular import between turns and shield, `src/engine/rules/turns.ts:7`
**Problem**: `turns.ts` imports `tickShield` from `powers/shield.ts`, and `powers/shield.ts:7` imports `seatAfter` from `turns.ts`.
**Why it matters**: It works today because both are only used inside functions at call time. A future top level use in either file breaks module load order in a confusing way.
**Suggested fix**: Move `tickShield` and `bounceStack` next to turn passing, or move `seatAfter` into a tiny shared file both import.

### 🟡 e2e flow is unproven and leans on a guessed seed, `e2e/powers.yaml:11`
**Problem**: The header says seed 219 fills your meter on turn three with no rival firing, but that was worked out with the test harness before bots fire (and before character resolution changes the table). Volt can now Freeze you or Steal your meter. It has also never run.
**Why it matters**: The flow may fail for game reasons, not app reasons, and the 30 round loop then ends without `fire-power` showing.
**Suggested fix**: When a simulator exists, run it once and re-pick the seed (or lower rival aggression for the flow). Until then, treat AC-12 and AC-17 as covered by `aim.test.tsx` only.

## Nits
- ⚪ `src/ui/match/FireControl.tsx:237`, `useBurnLimit` is exported and never used. Remove it.
- ⚪ `src/engine/index.ts:124`, `burnLimit` is exported from a deep rules path into the public engine API. Fine, but a one line note that UI and bots rely on it would help.
- ⚪ `src/engine/rules/powers/freeze.ts:246`, `(args as { target: number })` casts repeat in `steal.ts:484` and `wildfire.ts:539`. Safe after `argsOk`, but a typed helper would remove the casts.
- ⚪ `src/ui/PowerStatus.tsx:36`, `fresh` in `useStatusLife` is never reset to false. It only matters if a status re-forms while its overlay is still mounted, which the game cannot do inside the exit time today.

## Strengths
- The power rules read only public seat state plus the firer's own hand, through one shared `PowerInput`, so `legalPlays` from a view and `apply` from state cannot drift. A property test backs it.
- `firePower` checks follow the AC-2 order exactly, reject without touching state or RNG, and the freeze loop in `beginTurn` is bounded because each skip thaws one seat.
- The golden Classic replay test was tightened rather than loosened: it asserts the new seat fields are neutral and the golden JSON is untouched.
- Bot fire step keeps the documented RNG order and draws nothing when no fire is possible, so Classic and the spec 0007 arenas are unchanged.
- Aim mode, effects and overlays keep per frame motion on the UI thread, hide decoration from screen readers, and give every control a `testID` and role, with accessibility actions that send the same moves as touch.

## Test coverage
Strong. Engine powers (573 lines) cover each power, rejections, stack and freeze and shield interactions, plus simulate property runs at 2, 3 and 4 seats. Runner, character resolution, params budget, bot fire scoring and parity, the balance arena, aim mode, power feel, picker and Home all have tests. Gaps: AC-25 Bomb never burnable (above), the meter shake path (not implemented, so untested), and the Maestro flow, which has never run.
