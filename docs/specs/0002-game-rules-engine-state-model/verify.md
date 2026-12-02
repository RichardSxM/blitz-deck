# 0002. Verify: rules engine (classic, built by #3)

These steps prove AC-1 to AC-18. Each twist feature adds its own steps for AC-19 to AC-24 when it ships. The engine has no screen, so verification is the test suite plus a few spot checks.

1. **Purity and types.** Run `pnpm check`. Lint must pass with zero warnings (the engine purity rules in `eslint.config.js` cover `src/engine/`), and `tsc --noEmit` must pass.
2. **Full suite.** Run `pnpm test src/engine`. Every example test and property test passes.
3. **Simulation volume (AC-15).** Confirm the simulation test runs 1000 seeded classic matches with 2, 3 and 4 seats, every match reaches `phase: 'over'`, and the test finishes in under 10 seconds.
4. **Determinism (AC-3).** Pick any seed from the simulation run, record its moves, replay them from `createMatch` with the same seed, and compare: state and events must be deep equal.
5. **Error coverage (AC-12, AC-13).** Check that each error code in the spec's list has at least one test producing it, and that each such test asserts the returned state is the same object as the input.
6. **Hidden information (AC-14).** Check the property test that scans `view(state, seat)` for any card id held by another seat or sitting in the draw pile, and for `rng`, `claims` or `heldMove`.
7. **Hint agreement (AC-18).** Check the property test comparing `legalPlays` with what `apply` accepts over random states.
8. **Rulebook spot checks.** Read the example tests and confirm each rulebook line under *Setup*, *Your turn*, *BLITZ!*, *Winning* and *Safety net* has a named test.

## Added by /develop · 2026-12-02

_Value sourcing checks for the rows #3 owns, plus notes from the build. `/check verify` runs these; `/test` locks the durable ones._

### Commands
- [x] `pnpm test src/engine/__tests__/rng` → golden vectors pass (splitmix32 seed words, first 5 sfc32 outputs, a known shuffle, `deriveSeed` per seat). They were cross checked against the canonical sfc32 and splitmix32 reference code → AC-1, AC-3
- [x] `pnpm test src/engine/__tests__/simulate` → the 1000 match test reports its own duration under 10 s. Note: Jest's timeout does not stop a synchronous test, so read the duration from `--json` or `--verbose` output, not just pass or fail → AC-15

### Value sourcing
- [x] `tick.at`: a tick 1 ms before or after `nextDeadline(state)` is rejected with `BAD_TICK`; exactly at it is accepted (timeContract.test) → AC-13
- [x] BLITZ! deadline = `settle.at + blitzCallMs`: settle at 0 gives a window deadline of 2000; a call at 1999 is safe; at 2000 it is `DEADLINE_PENDING` and the tick draws 2 (classic.test, BLITZ!) → AC-9
- [x] Deal order, start card and first seat come from the seeded RNG: the same seed gives a deep equal match, a different seed a different hand, and seeds 0 to 99 pick every seat first at least once (create.test) → AC-1
- [x] Wild color comes from the play's `color`: a Wild with `color: 'd'` sets `activeColor` to `d`; no color or an unknown key gives `COLOR_REQUIRED` (classic.test, matching) → AC-4
- [x] Ranking points come from `cardOf(id).points`: numbers at face value, colored actions 10, wilds 20; ties share a place 1, 2, 2, 4 (cards.test, classic.test Winning) → AC-10
- [x] Stall guard uses `matchCapMs` and `turnCap`: a tick at 1,800,000 ends with `reason: 'matchCap'`; turn 2000 ends with `reason: 'turnCap'` → AC-11
- [x] `settle` delay is measured from the previous `now`: a settle at `now + 5001` is rejected with `SETTLE_TOO_LATE`, at `now + 5000` accepted → AC-13

### Notes for step 5 (error coverage)
- Twenty of the 27 codes are produced by tests. The other 7 (`NO_SLAM_WINDOW`, `NOT_A_TWIN`, `ALREADY_CLAIMED`, `OWN_PLAY`, `MOVE_ALREADY_HELD`, `METER_NOT_FULL`, `NO_POWER`) cannot occur yet: their twists are off in every match #3 allows (a slam or firePower gives `TWIST_DISABLED` first). #8 and #10 add those tests.
- `createMatch` throws when a ruleset turns on a twist whose rules are not built (`src/engine/rules/twists.ts`), so the `blitz` preset can be resolved but not played until Release 2.
