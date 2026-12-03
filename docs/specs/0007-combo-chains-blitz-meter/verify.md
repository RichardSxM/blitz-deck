# Verify: Combo chains & Blitz Meter · spec 0007 · updated 2026-12-03
_Steps derived from spec 0007 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones. Milestones append their steps as they land; so far only build plan task 1 (engine) is built._

## UI / manual
- (none yet: the Mode chip, slide gesture, meter and feedback arrive in build plan tasks 2 to 5)

## Commands
- [ ] `npx jest src/engine/__tests__/golden.test.ts` → the 2, 3 and 4 seat Classic matches recorded before #8 replay to identical final state and events (only `engineVersion` differs, 1 → 2) → AC-1
- [ ] `npx jest src/engine/__tests__/chains.test.ts` → runs up and down, sets of numbers, Skip, Reverse and Draw 2 sets (once per card), a Draw 2 set answering a stack, BAD_CHAIN for wraps, mixed shapes, wilds and Bombs, the validation order (NO_MATCH, COLOR_NOT_ALLOWED, MUST_ANSWER_PENALTY, TWIST_DISABLED, NOT_DRAWN_CARD), and `chainNext` cases all pass → AC-1
- [ ] `npx jest src/engine/__tests__/meter.test.ts` → a chain fills length − 1, answering a stack fills 1, the cap holds at 5, `powerArmed` only with a character, `firePower` empties the meter and makes the next seat draw 1, and NO_POWER and METER_NOT_FULL are produced; `builtTwists()` is `{ chains: true, meter: true }` → AC-1, AC-3 (engine side)
- [ ] `npx jest src/engine/__tests__/simulate.test.ts` → 1000 seeded Blitz matches at 2, 3 and 4 seats finish with cards conserved and `0 ≤ meter ≤ meterMax` after every move, inside the 10 s budget; `chainNext` agrees with `apply` on every walk; the property suite passes in both modes → AC-1, AC-2
- [ ] `pnpm test` (arena included) → the Classic arena suites from spec 0005 pass with no tuning change → AC-20 (early check, rechecked when bots chain)
- [ ] Vary the input: the golden replay must fail if a classic rule changes. Temporarily change `ENGINE_VERSION` to 3 and run the golden test → the version test fails, the replay tests still pass (only the version differs) → AC-1

## Acceptance-criteria coverage
- AC-1: covered by golden, chains, meter and simulate steps
- AC-2: covered by the simulate step
- AC-3: engine side only (`builtTwists()`), the mode wiring comes in task 2
- AC-20: early check only, owned by task 3
- AC-4 to AC-19, AC-21 to AC-23: not built yet
