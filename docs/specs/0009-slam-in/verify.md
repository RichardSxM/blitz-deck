# 0009 · Slam-In: verify steps

Written by `/develop Slam-In`. Each step is a recommendation for `/check verify Slam-In`. Tests named here run with `npx jest <name>`.

## Acceptance criteria

1. **AC-1**: `slam.test` slot rules pass; a Classic match never opens a window.
2. **AC-2**: `slamTwin` returns your twin only while a window exists, you are not `playedBy`, and you have no claim (`slam.test`).
3. **AC-3**: the tie, held beaten, held wins, same `at`, Draw 2 stack and chain scenarios pass (`slam.test`).
4. **AC-4**: the 1000 match simulation reaches `over`, conserves cards, and has at most one `slamWon` per window.
5. **AC-5**: a tap sends its touch down stamp, a flick never does (`hand.test`, `handSlam.test`); a touch spanning a pause sends nothing (`runnerSlam`); calibration takes 5 trips (`uiClock.test`).
6. **AC-6**: a twin tap sends `slam`, also as the next seat; an early tap clamps to `opensAt + 150`; a pending window tap is held to the settle (`runnerSlam`).
7. **AC-7**: a touch down just before close counts; at or after close it is "Too slow"; the settle after a winning slam waits out the 600 ms budget (`runnerSlam`).
8. **AC-8**: `arenaParity` passes, including the Hard 4 seat and Easy 2 seat bot slam matches; Classic parity is unchanged.
9. **AC-9**: `slamRace.test` "starts from the AC-9 dials".
10. **AC-10**: the `arena.test` Blitz suites pass with `slamIn: true` and see slams; read the report with `ARENA_MEASURE=slam npx jest arenaMeasure`.
11. **AC-11**: the `slamRace.test` bands hold (measured at build: Easy 1.8%, Normal 51.8%, Hard 77.8%).
12. **AC-12**: on device, the ring drains on every window, turns loud with your twin lifted and pulsing when you hold it, freezes on pause, and does not pulse under Reduce Motion.
13. **AC-13**: on device, SLAM! with your reaction time, the 240 ms snap, the shockwave and "Skipped" flashes; each is a fade under Reduce Motion.
14. **AC-14**: a late tap, and a held move that beats your claim, both spring the twin back with "Too slow" for 900 ms.
15. **AC-15**: a held card waits lifted and dimmed, a held draw pulses the pile, and a dropped held move shows "Slammed!".
16. **AC-16**: with VoiceOver, "Slam window, you hold the twin" plays once, the twin's label ends in "twin", and the "Slam" action sends the claim.
17. **AC-17**: the result panel shows "Slams" in Blitz and nothing in Classic.
18. **AC-18**: the `slam` breadcrumb carries `opensAt`, `closesAt`, `at`, `lagMs` and `outcome`.
19. **AC-19**: written, not run yet: `maestro test e2e/slam.yaml` on an EAS development build (or Expo Go, see the file header). Seed 42: a bot plays b8 about 3.7 s in, you tap your twin b8 (`card-33`), expect `callout-slam` and your chip going from 7 cards to 6.
20. **AC-20**: not run yet: iPhone 11 perf run under 1% janky frames.
21. **AC-21**: not run yet: playtest, 2 matches at each difficulty.

## Value sourcing

1. Window cue: `store.slam` opens and closes from the window events.
2. Do I hold the twin: `store.slam.twin` equals `slamTwin(view)`.
3. Ring drain: follows the runner clock (`ringLeft` tests).
4. Twin glow color: the card's own color.
5. Slam `card`: the store twin.
6. Slam `at`: the stamp plus the offset, clamped.
7. Slam `blitz`: armed only when the slam leaves 1 card.
8. Clock offset: from calibration.
9. Won: `slamWon.seat === 0`.
10. Too slow (beaten): `winner === null` with your claim set.
11. Too slow (late tap): a tap on `lastTwin`.
12. Reaction time: your claim `at` minus `opensAt`.
13. Win moment: slammer seat and card from `slamWon`.
14. Skipped seats: `turnSkipped` in the same batch.
15. Held move: `moveHeld` and your view's held move.
16. Held move dropped: `heldMoveRejected` for seat 0.
17. Bot notice and delay: `slamDelay` with the skill, style and seat stream.
18. Bot slam timing: applies at `opensAt + delay`.
19. Result line: `matchOver` stats `slams`.
20. Breadcrumb lag: the stamp lag.
21. Budgets: 600 and 300 ms in `budget.ts`.
