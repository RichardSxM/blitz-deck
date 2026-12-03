# Verify: Bot opponents · spec 0005 · updated 2026-12-02
_Steps derived from spec 0005 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual (iPhone, dev client on this branch)
- [x] Open `/match?difficulty=hard` → the table deals 4 seats; each opponent chip shows a rival name with its tag under it (Volt "Aggro", Nova "Careful", Pixel "Chaos") → AC-1, AC-3 · 2026-12-03: confirmed on the iPhone via the dev Play buttons
- [x] With VoiceOver on, focus an opponent chip on its turn → it reads like "Volt, Aggro, 5 cards, their turn" → AC-3 · 2026-12-03: confirmed on the iPhone via the dev Play buttons
- [x] Tap Pause → the overlay reads "Hard · 4 players" → AC-2 · 2026-12-03: confirmed on the iPhone via the dev Play Hard button
- [x] Open `/match?seats=2&difficulty=easy` → pause reads "Easy · 2 players", one opponent chip → AC-2 · 2026-12-03: no button for 2 seats, covered by `paramsBudget.test.ts` (passed)
- [x] Open `/match?difficulty=expert` (and with no `difficulty`) → pause reads "Normal · 4 players" → AC-2 · 2026-12-03: the no difficulty case confirmed on the iPhone via the plain Play button; junk value covered by `paramsBudget.test.ts` (passed)
- [x] Finish a match, tap Rematch → the same rivals sit in the same seats, same difficulty line, a new deal → AC-1 · 2026-12-03: confirmed on the iPhone via the dev Play buttons
- [x] Pause → Restart → confirm → same rivals and difficulty, a new deal → AC-1 · 2026-12-03: confirmed on the iPhone via the dev Play buttons
- [x] Watch several bot turns → each bot waits a beat before moving (no instant plays, never over about 2 s) → AC-10 · 2026-12-03: confirmed on the iPhone via the dev Play buttons
- [x] At Easy, leave a bot at 1 card unarmed: sometimes it calls BLITZ! late (inside 2 s), sometimes it gets the 2 card penalty → AC-9 · 2026-12-03: confirmed on the iPhone via the dev Play buttons
- [x] Playtest: 3 or more matches at each difficulty; Easy is winnable, Hard beats you sometimes, and you can tell Volt (attacks), Nova (holds +2s and Wilds) and Pixel (swaps colors, odd draws) apart. Record the results here → AC-13 · 2026-12-03: the engineer confirmed on the iPhone that Easy is winnable, Hard beat them at least once, and the three personalities are easy to tell apart
- [x] Dev peek (pause → Show bot hands) still works in the dev build and is absent in production → AC-14 · 2026-12-03: confirmed on the iPhone dev build; production absence covered by `runner.test.ts` (passed)

## Commands
- [x] `npx jest src/bots/__tests__/policy.test.ts` → styles, dials, RNG order, pacing pass → AC-1, AC-4 to AC-8, AC-10
- [x] `npx jest src/match/__tests__/runnerBots.test.ts src/match/__tests__/runnerLateDrop.test.ts src/match/__tests__/runnerFailure.test.ts` → lineup, seat meta, late calls, stale call drop and error path pass → AC-1, AC-2, AC-9, AC-14
- [x] `npx jest src/match/__tests__/arenaParity.test.ts` → runner and arena moves identical, including a match with bot late calls → AC-4, AC-11, AC-12
- [x] `npx jest src/bots/__tests__/arena.test.ts` → legality (9000 matches), determinism, stale turn move, Easy, Normal and Hard win rates and fingerprints pass → AC-4, AC-11, AC-12
- [x] `ARENA_MEASURE=1 npx jest arenaMeasure` → prints the current win shares and fingerprint ratios → AC-11, AC-12
- [x] `grep -rn "bots/starter" src --include=*.ts --include=*.tsx | grep -v "^src/bots/"` → no output (the runner no longer imports the starter bot) → AC-15
- [x] `pnpm check` → lint, format and typecheck clean (engine purity holds for `src/bots/`) → AC-4

## Value sourcing
- [x] Lineup: `/match?seed=42` twice → same rivals in the same seats; `seed=43` → may differ; Restart keeps the first lineup → covered by `runnerBots.test.ts`
- [x] Difficulty: vary the route param (easy, normal, hard, junk, missing) → pause line follows, junk and missing give Normal → `paramsBudget.test.ts`
- [x] `seatMeta`: seat 0 is "You" with no tag; seat i is the roster row of `lineup[i − 1]` → `runnerBots.test.ts`
- [x] Bot move and `at`: same seed, lineup, difficulty and human moves → identical moves and times → `runner.test.ts`, `arenaParity.test.ts`
- [x] Rival card counts and next or previous seat: a hit seat at 2 and 1 cards changes Volt's and Nova's choice; a Flip with low seats on both sides adds both redirect terms → `policy.test.ts`
- [x] Late call window: each bot call lands 500 to 1799 ms after the settle that opened it, at its own wall time, and no penalty follows → `runnerBots.test.ts`
- [x] Late call still valid at fire: stale calls are dropped with no error → `runnerLateDrop.test.ts`
- [x] Sentry report setup carries `difficulty` and `lineup` → `runnerFailure.test.ts`
- [x] AC-11 win share: seat 0 alone in first place counts, a tie is a loss → `support/arenaRuns.ts`
- [x] AC-12 counters: summed per personality before dividing, zero denominators fail → `arena.test.ts`

## Acceptance-criteria coverage
- AC-1 lineup and roster: `policy.test.ts`, `runnerBots.test.ts`, manual rematch and restart steps
- AC-2 difficulty: `paramsBudget.test.ts`, `panels.test.tsx`, manual pause steps
- AC-3 tags and labels: `PlayerChip.test.tsx`, `hand.test.tsx`, `matchScreen.test.tsx`, VoiceOver step
- AC-4 legal, pure, exact: `arena.test.ts`, `arenaParity.test.ts`, `pnpm check`
- AC-5, AC-6, AC-7 styles: `policy.test.ts`, fingerprints in `arena.test.ts`, playtest
- AC-8 dials: `policy.test.ts`
- AC-9 late calls: `runnerBots.test.ts`, `runnerLateDrop.test.ts`, manual Easy step
- AC-10 pacing: `policy.test.ts`, manual pacing step
- AC-11 win rates: `arena.test.ts` (Easy 44.2%, Normal 27.6%, Hard 24.1% all pass; Hard is judged at most 26% and at least 2 points below Normal)
- AC-12 fingerprints: `arena.test.ts` (Volt 1.57x, Nova 4.64x, Pixel 1.32x)
- AC-13 playtest: manual, passed on the iPhone 2026-12-03
- AC-14 errors and fairness: `runnerFailure.test.ts`, `runner.test.ts` fairness cases, dev peek step
- AC-15 starter bot for tests only: grep step
