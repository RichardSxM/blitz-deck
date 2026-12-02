# 0004. Match table: verification

How to prove the acceptance criteria in [index.md](index.md). Agent steps run on the Mac. Device steps run on the iPhone 11 in Expo Go with `pnpm start:go:perf`, unless a step says dev mode (`pnpm start:go`).

## Agent steps

1. `pnpm check` passes (lint with zero warnings, format, typecheck). The import direction lint shows nothing new under `src/match/`, `src/bots/`, `src/render/table/` and `src/ui/match/`.
2. `pnpm test` passes, including the runner scenarios (happy path, held tap, late tap, pause, failure, fairness) and the 500 seed starter bot simulation. Covers AC-9, AC-10, AC-11, AC-14, AC-15, AC-16.
3. The banned names test still passes with the callout tokens added. Covers AC-8.
4. `e2e/match.yaml` passes `maestro` syntax validation (it runs later, under #20).

## Device steps (you, on the iPhone 11)

1. (Removed after the cross check: tap stamps are on JS in Release 1, so no clock proof runs here. #10 owns it.)
2. **Start**: tap Play on home. The deal animates and your first turn (or a bot's) starts within 2 s. AC-1.
3. **A full match by thumb**: play to the end using only your right thumb. Playable cards rise and pulse on your turn, the banner shows, and others stay flat. Flick one card up to play it. AC-3, AC-4, AC-5.
4. **Prism**: play a Prism, check the four way picker (each with its color and shape), cancel once by tapping outside, then pick a color. The ring shows the new color. AC-5, AC-8.
5. **Draw and keep**: draw until a playable card comes up. It lands raised, and Keep appears. Keep it once, then play one another time. AC-6.
6. **BLITZ!**: at 2 cards, arm BLITZ! then play (safe). In another match, play to 1 card unarmed and tap the pulsing button in time (safe). Then miss it once and watch the "Missed BLITZ!" callout and 2 cards fly in. AC-7.
7. **HUD**: see a Flip flip the arrows, a +2 stack show its badge with the target chip pulsing, and the callouts. AC-8.
8. **Early tap**: while the opponent's card is still landing just before your turn, tap a card that will be playable. It plays the moment your turn opens. AC-10.
9. **Pause**: tap pause, then switch apps for 10 s and come back. The overlay is still there, nothing moved, and Resume continues. Try Restart and Quit, each asking to confirm. AC-12.
10. **Result**: win one match (burst, "YOU WIN") and lose one (dim, winner glows). Check placings, your stats, time and turns. Tap Rematch, and a new deal starts in place. AC-13.
11. **Seat counts** (dev mode): open `/match?seats=2` and `/match?seats=3` through an Expo Go deep link (`exp://<your Metro address>/--/match?seats=2`), and check the opponent layouts. AC-2.
12. **Big hand**: in dev mode with a fixed seed that gives you a big hand (or the dev peek to steer), take a +4 stack. The hand splits into two rows, and every card is still tappable. AC-3.
13. **Dev peek** (dev mode): toggle it in the pause overlay. Bot hands show face up. AC-15.
14. **Smoothness**: in perf mode, finish a 4 seat match and read the jank readout in the pause overlay: under 1%. AC-17.
15. **Reduce Motion**: turn it on in iOS settings, relaunch, play a few turns. Short fades, no particles, nothing snaps. AC-17.
16. **VoiceOver**: with VoiceOver on, hear your turn announced, a card's name, an opponent chip, and the result panel. AC-18.
17. **Error panel**: the Jest failure scenario (agent step 2) proves the logic. On device, check once that the panel renders, by temporarily stubbing the starter policy to return an illegal move in a local edit you don't commit. Sentry should receive the event with the seed and moves. AC-14.

Record each step's outcome and date here when you run it.
