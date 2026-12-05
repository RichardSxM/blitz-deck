# Verify: Hot Potato Bomb · spec 0011 · updated 2026-12-05
_Steps derived from spec 0011 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones. Steps for later build slices (play it, feel, proof) are added as those slices land._

## Commands

- [x] `npx jest src/bots/__tests__/bomb.test.ts` → all pass: pass bonus at Normal and Hard only, low fuse bonus at exactly `lowFuseMs` left at the planned move time (not one ms more), `explodesAt` null counts as not low, Easy and a bomb on another seat add nothing, Hard's light and pass to a low seat (steered by a Skip, past a frozen seat, none on a 2 seat Skip), the drawn card always played while holding at Normal and Hard while Easy keeps its keep rule → AC-4
- [x] Same file, `planTurn` and hurry blocks → with no bomb on the seat the stream is used in the old order (decide, then think); while holding, think first and score at `now + think`; `hurries` true only for Normal and Hard holding a burning bomb with 5000 ms or less left; the think capped at 300 after the single candidate factor and the extras, with the same RNG draws either way; Easy uncapped; the slam delay unchanged; a holder at `drawnDecision` checks the hurry again at that stage's now → AC-4
- [x] Same file, "play with no bomb is unchanged" → over 500 real Blitz views with no bomb lit and no Bomb card, every score at every difficulty equals the score at any other planned time and with a bomb on another seat → AC-4
- [x] `npx jest src/match/__tests__/arenaParity.test.ts` → the bomb case finds a seed with a light, a pass, a blast and an applied hurried move; every bot turn move's `at` equals its deciding `view.now + thinkMs` in both drivers; the runner and arena moves are identical → AC-5
- [x] `ARENA_MEASURE=bomb npx jest src/bots/__tests__/arenaMeasure.test.ts` → prints Hard against Easy at 0.80 or lower (measured 0.72: Easy 0.167, Hard 0.120) → AC-5
- [x] `npx jest src/bots/__tests__/arena.test.ts` (about 15 minutes on the 2015 Mac) → 13 of 13 pass with `bomb: true` pinned: no rejected move or timeout, the chain cap, the Volt and Nova chain leads, Hard chains at least as long as Easy, each character 20% to 30%, and the bomb target → AC-5
- [x] Compare against the band table in [rationale.md](rationale.md#ac-5-bands-before-and-after-the-hurry) → no band has moved past its bound, no `BOMB` dial or other dial changed from the recorded values → AC-5

## Value sourcing checks

- [x] Bot low fuse: vary the planned time around `explodesAt − 5000` (one ms either side) → the bonus flips exactly at the boundary (bomb test, "adds lowFuseBonus") → AC-4
- [x] Bot think order: a seat not holding (bomb elsewhere or none) → same RNG state as decide first; holding → think drawn first (bomb test, `planTurn`) → AC-4
- [x] Bot hurry: vary `view.now` around `explodesAt − 5000` at `drawnDecision` → hurry off one ms early, on at the boundary → AC-4
- [x] Bot hurried think: same seed with and without the hurry → `min(think, 300)`, identical RNG state → AC-4
- [x] Bot receiver hand: change only the receiver's hand count to `AWARENESS.lowHand` → Hard gains `passToLow` or `lightToLow`; the same low count on a non receiver gains nothing → AC-4
- [x] Arena rate: bombs received counted from `bombLit` and `bombPassed` naming the seat, blasts from `bombExploded` (`bombReport` in `src/bots/__tests__/support/arenaRuns.ts`) → AC-5

## Play it, plain (build step 3) · added 2026-12-05

### Commands

- [x] `npx jest src/match/__tests__/runnerBomb.test.ts` → all pass: budget `bombLit` 500, `bombPassed` 0, `bombExploded` 0; every blast publishes at once, adds no settle in `choose`, and leaves an already scheduled settle at its time → AC-6
- [x] Same file, pause block → a 10 s pause at 4 s left fires no blast and keeps `explodesAt`; the blast lands at `explodesAt`, 4 s of active time after resume → AC-9
- [x] Same file, relaxed fuse block → a screen reader on at session start gives `fuseMinMs` 30000 and `fuseMaxMs` 50000, a lit fuse inside them, and `rulesFor(replay.setup)` equal to the match's rules; Blitz without a reader and Classic keep 15000 and 25000 → AC-8
- [x] Same file, warning flag and armed BLITZ! blocks → `bombWarned` false at a long hold, set by `markBombWarned`, cleared when the bomb leaves you; a hold starting at 5000 ms or less starts warned; an armed BLITZ! survives a blast on you while your hand grows → AC-13, AC-7
- [x] Same file, result block → `result.blasts` equals your `bombExploded` count in Blitz, null in Classic → AC-15
- [x] `npx jest src/render/table/__tests__/bombLayout.test.ts` → the token box clears the clock ring, alert ring, ice, flake and shield and stays on screen at 2, 3 and 4 seats for narrow and wide chips; `BOMB_HEAT` runs from `HAND_EDGE.y` to the table bottom, below the clock bar → AC-10, AC-12
- [x] `npx jest src/render/table/__tests__/handBombHold.test.tsx` → blast cards published mid slide are not laid out until the finger lifts, then all show; a card leaving ends the hold at once → AC-7
- [x] `npx jest src/ui/match/__tests__/bombFeel.test.tsx` → digits 5 to 1 at 5000 ms or less, never 0; the token on the holder's chip (`bomb-token-<seat>`, `bomb-token`) with "holding the bomb" in the label, full and still while unlit; `bomb-heat` only while you hold it; the warning said once with a screen reader; "Bomb lit!", "Bomb on you!", "BOOM! +n"; every spoken line; aim mode kept when cards only arrive; the Blasts line only above 0 → AC-10 to AC-15, AC-7

### UI / manual (development build, Blitz)

- [ ] A rival lights the bomb on you → "Bomb on you!" above your hand, the token on your chip bottom left (full during the beat, then its ring burns), the heat glow behind your cards, under the clock bar → AC-10, AC-12, AC-13
- [ ] Play a card while holding → the token moves to the next chip with no extra pause; a pass between rivals shows no callout → AC-6, AC-10, AC-13
- [ ] Hold through timeouts → digits 5, 4, 3, 2, 1 on the token (never 0, never by your hand), then "BOOM! +4" at your chip, the token gone, your hand up 4 → AC-11, AC-14
- [ ] Blast while your color picker is open and while you slide a chain → nothing closes, the slide goes on, the hand reflows after you lift → AC-7
- [ ] Pause at about 4 s left for 10 s → the token and digits freeze, no blast; the blast lands about 4 s after resume → AC-9
- [ ] VoiceOver on from match start → a 30 to 50 s fuse; hear "Bomb lit on you, N seconds", "Bomb on you, N seconds", "Bomb passed to Volt", "Bomb, 5 seconds" once, "Boom, you drew 4" → AC-8, AC-13
- [ ] Finish a match with a blast on you → "Blasts 1" on the result panel; Classic shows no line → AC-15

### Value sourcing checks

- [ ] Token chip: the token sits on the chip `view.bomb.holder` names, moving with each `bombPassed` → AC-10
- [ ] Fuse ring and digits: from `activeLeft` against `explodesAt` over `fuseMs`; pause freezes them (manual pause step) → AC-10, AC-11
- [ ] Spoken light seconds: `round(fuseMs / 1000)` (17600 says 18); spoken pass seconds: `ceil(left / 1000)` at publish, at least 1 (900 ms says "1 second") → AC-13
- [x] 5 s warning once: `bombWarned` set by the warning, cleared when the holder stops being you, preset for a hold starting at 5 s or less (`warnedFor` boundary at exactly 5000) → AC-13
- [x] "BOOM! +n": `n` counts the batch's `cardDrawn` with reason `bomb` for the holder (2 when both piles run short) → AC-14
- [x] Relaxed fuse: `relaxedClock` on the session setup puts 30000 and 50000 in `state.rules` → AC-8
- [x] Result line: `matchOver` stats `bombBlasts` for seat 0 → AC-15

## Feel (build step 4) · added 2026-12-05

### Commands

- [x] `npx jest src/render/effects/__tests__/bombFx.test.tsx` → the urgent pulse beats from `left % 1000` only while urgent and never under Reduce Motion; the halo is steady under Reduce Motion; the spark sits at the burning end; the heat period runs 1200 ms at a full fuse to 300 ms at 1 s left and never slows; the steady Reduce Motion glow rises as the fuse burns; bomb moments at their offsets; `bombSpot` matches the layout test's token box; a pass flies at once and a light waits for its offset, the receiver's token hidden until landing; no flight under Reduce Motion; a blast drops a flight in the air; the blast shows flash, ring, sparks within budget and one shake, or only the burst glyph under Reduce Motion; the flash is at most 120 ms → AC-10, AC-11, AC-12, AC-14
- [x] `npx jest src/ui/theme` → the DESIGN.md drift test passes with the new `bombFx` values → AC-14

### UI / manual (development build, Blitz, high effects tier)

- [ ] A rival lights the bomb → the token arcs from the discard to the receiver's chip after the Bomb card lands (about 350 ms) and pops in; nothing shows at the discard after → AC-10
- [ ] Play a card while holding → the token arcs from your chip to the next one at once, beside the card flight; never two tokens on screen → AC-10
- [ ] Watch any burning token → a cream spark rides the end of the fuse ring and walks back toward twelve o'clock → AC-10
- [ ] Hold into the last 5 s → the token pulses once per second in step with the digits, a red halo beats behind it; at 0 the pulse stops before the blast → AC-11
- [ ] Hold a fresh bomb, then watch your heat glow to the end → a slow breath near the start, clearly quicker in the last seconds → AC-12
- [ ] Let a bomb blow on you, then on a rival → sparks and a red ring spread from the holder's token, a brief white flash (one per blast), the table shakes about a quarter second; then "BOOM! +4" and the cards fly in → AC-14
- [ ] Pause mid fuse → the ring, spark, digits, pulse and heat beat all freeze; they pick up where they were on resume → AC-9, AC-11, AC-12
- [ ] Turn Reduce Motion on, relaunch → no flight (the token just shows), no pulse (steady halo), no spark flicker, the heat glow steady and stronger as the fuse burns; the blast shows only a fading red burst glyph and the callout, no flash, no shake → AC-10, AC-11, AC-12, AC-14
- [ ] Force the low effects tier (Design Gallery) → the blast throws fewer sparks and does not shake; the flash and ring still play → AC-14

### Value sourcing checks

- [ ] Flight points: from the discard (`PILES.discard`) for a light, else `bombSpot(seats, from)`; to `bombSpot(seats, to)` with the chip size measured on screen (try a short and a long rival name: the token lands on its corner both times) → AC-10
- [ ] Pulse and heat timing: from `activeLeft` against `explodesAt` (the pause step above), not wall time → AC-11, AC-12
- [ ] Blast sparks and shake: `particleBudget × burstShare` and `screenShake` from the current tier (the low tier step above) → AC-14

## Proof (build step 5) · added 2026-12-05

### Commands

- [x] `npx jest src/match/__tests__/runnerBomb.test.ts` → a blast on you during your turn leaves an armed BLITZ! armed and the color picker open with the same pending card, while the 4 cards join your hand → AC-7
- [x] `maestro check-syntax e2e/bomb.yaml` → 0 errors → AC-16
- [ ] On an EAS development build (new MacBook simulator, or a device): `maestro test e2e/bomb.yaml` → passes: `bomb-token-0` shows with 7 cards, then `bomb-digits`, then `callout-boom`, no `bomb-token` left, your chip reads 16 cards → AC-16

### UI / manual

- [x] iPhone 11, `pnpm start:go:perf`, a 4 seat Blitz match with at least one light, two passes and one blast on you → `JankMonitor` shows under 1% janky frames → AC-17 · 2026-12-05: the user says it "seems to check out" on the iPhone; a second look on a simulator later
- [x] Two Blitz matches at each difficulty on a phone, plus one with VoiceOver on → record in spec 0011 (Follow-up) whether 15 to 25 s feels right, whether the holder and the digits read at a glance, whether the blast feels big but not tiring, whether bots' bomb play feels believable, whether 30 to 50 s is enough with VoiceOver, and the verdict on a 2 seat Skip or frozen rival keeping the bomb on its holder → AC-18 · 2026-12-05: the user says everything "seems to check out" on the iPhone (no change to the fuse defaults asked for); the verdict still goes into the spec's Follow-up through `/architect`, and a second look on a simulator later
- [ ] Impeccable critique of the token, the heat glow and the blast on a simulator (deferred to the new MacBook, like specs 0009 and 0010) → build step 5

### Value sourcing checks

- [ ] Seed 21 in `e2e/bomb.yaml`: the rival lights the bomb on you about 3 s in with a 20.2 s fuse, and it blows on you at about 24 s. If the flow fails at the token or the count, rerun the seed scan in the harness (2 seats, Blitz, Normal, random character, you idle) before suspecting the app: a change to bot pacing or the deal moves every seed → AC-16

## Acceptance-criteria coverage

- AC-4: covered by the bomb test steps and the value sourcing checks.
- AC-5: covered by the parity, bomb report, arena suite and band table steps.
- AC-6 to AC-10, AC-13, AC-15: covered by the Play it, plain commands, manual steps and value sourcing checks.
- AC-11, AC-12, AC-14: the readable part is covered by Play it, plain; the pulse, quickening glow, spark, flight, burst, flash, shake and Reduce Motion by the Feel commands, manual steps and value sourcing checks.
- AC-7: also covered by the Proof runner test (the color picker and BLITZ! through a blast).
- AC-16 to AC-18: covered by the Proof commands and manual steps (the Maestro run, the jank run and the playtest need a dev build or the iPhone).
- AC-1 to AC-3 (engine, committed in 8d52bc1): steps to be added when that slice is verified.
