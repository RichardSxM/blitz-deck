# Verify: Hot Potato Bomb · spec 0011 · updated 2026-12-05
_Steps derived from spec 0011 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones. Steps for later build slices (play it, feel, proof) are added as those slices land._

## Commands

- [ ] `npx jest src/bots/__tests__/bomb.test.ts` → all pass: pass bonus at Normal and Hard only, low fuse bonus at exactly `lowFuseMs` left at the planned move time (not one ms more), `explodesAt` null counts as not low, Easy and a bomb on another seat add nothing, Hard's light and pass to a low seat (steered by a Skip, past a frozen seat, none on a 2 seat Skip), the drawn card always played while holding at Normal and Hard while Easy keeps its keep rule → AC-4
- [ ] Same file, `planTurn` and hurry blocks → with no bomb on the seat the stream is used in the old order (decide, then think); while holding, think first and score at `now + think`; `hurries` true only for Normal and Hard holding a burning bomb with 5000 ms or less left; the think capped at 300 after the single candidate factor and the extras, with the same RNG draws either way; Easy uncapped; the slam delay unchanged; a holder at `drawnDecision` checks the hurry again at that stage's now → AC-4
- [ ] Same file, "play with no bomb is unchanged" → over 500 real Blitz views with no bomb lit and no Bomb card, every score at every difficulty equals the score at any other planned time and with a bomb on another seat → AC-4
- [ ] `npx jest src/match/__tests__/arenaParity.test.ts` → the bomb case finds a seed with a light, a pass, a blast and an applied hurried move; every bot turn move's `at` equals its deciding `view.now + thinkMs` in both drivers; the runner and arena moves are identical → AC-5
- [ ] `ARENA_MEASURE=bomb npx jest src/bots/__tests__/arenaMeasure.test.ts` → prints Hard against Easy at 0.80 or lower (measured 0.72: Easy 0.167, Hard 0.120) → AC-5
- [ ] `npx jest src/bots/__tests__/arena.test.ts` (about 15 minutes on the 2015 Mac) → 13 of 13 pass with `bomb: true` pinned: no rejected move or timeout, the chain cap, the Volt and Nova chain leads, Hard chains at least as long as Easy, each character 20% to 30%, and the bomb target → AC-5
- [ ] Compare against the band table in [rationale.md](rationale.md#ac-5-bands-before-and-after-the-hurry) → no band has moved past its bound, no `BOMB` dial or other dial changed from the recorded values → AC-5

## Value sourcing checks

- [ ] Bot low fuse: vary the planned time around `explodesAt − 5000` (one ms either side) → the bonus flips exactly at the boundary (bomb test, "adds lowFuseBonus") → AC-4
- [ ] Bot think order: a seat not holding (bomb elsewhere or none) → same RNG state as decide first; holding → think drawn first (bomb test, `planTurn`) → AC-4
- [ ] Bot hurry: vary `view.now` around `explodesAt − 5000` at `drawnDecision` → hurry off one ms early, on at the boundary → AC-4
- [ ] Bot hurried think: same seed with and without the hurry → `min(think, 300)`, identical RNG state → AC-4
- [ ] Bot receiver hand: change only the receiver's hand count to `AWARENESS.lowHand` → Hard gains `passToLow` or `lightToLow`; the same low count on a non receiver gains nothing → AC-4
- [ ] Arena rate: bombs received counted from `bombLit` and `bombPassed` naming the seat, blasts from `bombExploded` (`bombReport` in `src/bots/__tests__/support/arenaRuns.ts`) → AC-5

## Acceptance-criteria coverage

- AC-4: covered by the bomb test steps and the value sourcing checks.
- AC-5: covered by the parity, bomb report, arena suite and band table steps.
- AC-1 to AC-3 (engine, committed in 8d52bc1) and AC-6 to AC-18 (later slices): steps to be added as those slices are verified or built.
