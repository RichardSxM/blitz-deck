# Verify: Shot Clock · spec 0010 · updated 2026-12-04
_Steps derived from spec 0010 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual (EAS development build on a phone)
- [ ] Open `blitzdeck-dev://match?seats=2&seed=3&mode=blitz`, do nothing on your first turn → the bar drains along the top of your hand and a ring drains around your chip, in step → AC-9, AC-10
- [ ] Keep waiting → in the last 3 s the ring and the bar turn yellow, thicken and pulse; big 3, 2, 1 show above the bar; 0 never shows → AC-11
- [ ] At zero → "Time's up!" pops above your hand, a card flies in, your chip goes from 7 to 8 cards → AC-12, AC-16 (`maestro test e2e/clock.yaml`)
- [ ] On a rival's turn → only that rival's chip wears the ring; no bar, no digits; nothing is drawn at the discard → AC-9
- [ ] Open the color picker with a Prism, and let the clock run out → the picker closes and nothing is played → AC-6
- [ ] Start a slide or a flick and hold it past zero → the cards snap back, nothing is sent, no shake → AC-6
- [ ] Draw a playable card and wait → the 3 s decision is urgent from its start; at zero "Kept" shows and the card stays in your hand → AC-11, AC-12
- [ ] Get a stack aimed at you and let the clock run out → you take the whole stack ("Time's up!") → AC-1, AC-12
- [ ] At about 2 s left, background the app for 10 s and return, then resume → the ring and bar sat still; the timeout lands about 2 s after resume → AC-8
- [ ] Finish a Blitz match with at least one timeout → the result panel shows "Timeouts N"; a Blitz match with none, or any Classic match, shows no such line → AC-14
- [ ] Turn on Reduce Motion → no pulse and no digit pop; the yellow, the thicker stroke and the digits stay → AC-11
- [ ] Turn on VoiceOver, start a Blitz match → your turns last 15 s and drawn decisions 8 s; "3 seconds" is heard once per turn; a timeout says "Time's up, you drew 1" and a rival's says "Volt ran out of time". Turn VoiceOver off mid match → still 15 s until the next match → AC-7, AC-12, AC-13
- [ ] Classic match → no ring, no bar, no digits → AC-1
- [ ] iPhone 11, `pnpm start:go:perf`, a 4 seat Blitz match with one of your timeouts and one urgent drawn decision → under 1% janky frames on `JankMonitor` → AC-17
- [ ] Playtest two Blitz matches per difficulty plus one with VoiceOver; record whether 6 s, 3 s, 15 s and 8 s feel right in the spec → AC-18

## Commands
- [ ] `npx jest src/engine/__tests__/clock.test.ts` → deadlines, both timeout stages, stack, shield, freeze, same `at` ordering, setup error, 1000 seeded simulations with timeouts of both stages → AC-1, AC-2, AC-3
- [ ] `npx jest src/engine/__tests__/golden.test.ts` → the Classic golden replay is identical at engine version 5 → AC-1
- [ ] `npx jest src/bots/__tests__/clock.test.ts src/bots/__tests__/arena src/match/__tests__/arenaParity` → longest bot think 2100 ms below 3000; arenas pass their bands with the clock pinned and `playArena` throws on any timeout; parity holds in Blitz → AC-4
- [ ] `npx jest src/match/__tests__/runnerClock.test.ts` → timeout batch and its 400 ms budget, the 300 ms late yield letting a tap land first, late taps dropped and counted, the `clock` breadcrumb, pause, relaxed clock, result timeouts → AC-5 to AC-8, AC-14, AC-15
- [ ] `npx jest src/ui/match/__tests__/shotClock.test.tsx src/ui/match/__tests__/slamFeel.test.tsx` → urgency math, ring, bar, callouts, spoken lines, result line, the app state pause, the shared active time helper → AC-8 to AC-14
- [ ] `pnpm check` → lint, format, typecheck clean

## Value sourcing
- [ ] Deadline: settle at 250 → `turn.deadline` 6250; drawn decision settled at 1400 → 4400 (`clock.test`)
- [ ] Who and which stage: tick at the deadline with seat 0 in `drawnDecision` → `timeout { seat: 0, stage: 'drawnDecision' }`
- [ ] Amount: with a +4 stack aimed at you → 4 drawn as `penalty`; without → 1 drawn as `timeout`
- [ ] Ring and bar fraction: change the pause total or the clock offset → the fraction follows active time, frozen while paused (`slamFeel.test`, `activeClock`)
- [ ] Which chip: rival current → `clock-ring-<rival>` only
- [ ] Digit: left 2999 → 3, 2000 → 2, 1 → 1, 0 → none
- [ ] Spoken amount and name: batch with `penaltyTaken` 4 → "you took 4"; rival seat 1 named Volt → "Volt ran out of time"
- [ ] Relaxed clock: screen reader on at session start → `state.rules` carries 15000 and 8000 and `replay().setup.relaxedClock` rebuilds it with `rulesFor`
- [ ] Result line: your `matchOver` stats `timeouts` equal the count of your `choose` timeout events
- [ ] Breadcrumb: a 300 ms late fire → `lateMs` 300, `yielded` true; on time → 0, false; two taps after the timeout → `lateTaps` 2
- [ ] Winner's clock after a slam: settle at 1500 → deadline 7500

## Acceptance-criteria coverage
- AC-1 to AC-3: Commands 1, 2 · AC-4: Commands 3 · AC-5, AC-6, AC-15: Commands 4 and UI picker, slide steps · AC-7: Commands 4 and VoiceOver step · AC-8: Commands 4, 5 and pause step · AC-9 to AC-13: Commands 5 and UI steps · AC-14: Commands 4, 5 and result step · AC-16: `e2e/clock.yaml` · AC-17: perf step · AC-18: playtest step
