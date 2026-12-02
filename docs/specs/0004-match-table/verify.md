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

## Build task 3: playable table (added 2026-12-02)

_Steps for the skateboard table, from AC-1, AC-2, AC-3, AC-5, AC-6, AC-13 and the Value sourcing rows they touch. `/check verify` runs these; `/test` locks the durable ones._

### Commands
- [ ] `pnpm check` → zero lint warnings, Prettier clean, typecheck clean → all
- [ ] `npx jest src/render/table src/ui/match` → the timeline lands every play within 240 ms, snaps to the view at batch end and on rematch, hand strips stay at least `hand.minStrip` up to 12 cards, and the real screen plays a full match through its controls, shows `result-panel` and rematches → AC-3, AC-5, AC-6, AC-9, AC-13

### Device (iPhone 11, Expo Go, `pnpm start:go`)
- [ ] Home → tap `play-button` → `/match?seats=4` opens, cards fly from the draw pile to all four seats, your first turn (or a bot's) starts within 2 s → AC-1
- [ ] Swipe right from the left edge mid match → nothing happens (swipe back is off) → AC-12
- [ ] Look at the deal → you sit bottom, Volt left, Nova top center (raised), Pixel right; each opponent shows a fan of up to 7 backs over a chip with name and count; draw pile left of center, discard right of center, BLITZ! bottom right → AC-2
- [ ] Check your hand order → grouped Magenta, Cyan, Lime, Amber; numbers ascending, then Block, Flip, +2; Prism and Prism +4 last → AC-3 (Value sourcing: hand order)
- [ ] Draw a card → it flies from the pile and slides into its sorted slot, the neighbors shift → AC-3, AC-6
- [ ] On your turn → only legal cards rise and glow, the draw pile glows; off turn the hand dims slightly → AC-4 (Value sourcing: hand card state, draw pile glow, hand dimmed)
- [ ] Tap a playable card → it flies to the discard and lands face up; tap an unplayable card → it shakes, nothing is sent → AC-5
- [ ] Tap a Prism → four color buttons fan around the discard (each with its shape); tap outside → picker closes, card stays; tap the Prism again and pick Cyan → it lands showing Cyan → AC-5 (Value sourcing: discard Prism color)
- [ ] Draw until a playable card comes → it lands raised and `keep-button` appears under the pile; tap Keep → the turn passes; another time tap the drawn card → it plays → AC-6 (Value sourcing: Keep shown)
- [ ] Draw an unplayable card → the turn passes with no Keep → AC-6
- [ ] At 2 cards with one playable → BLITZ! lights; tap it, then play → no penalty at 1 card → AC-7 (pulled forward so a match can be won)
- [ ] Watch opponents play → their card flies from their fan to the discard, the chip count and fan drop; their draws fly from the pile to their fan → AC-2, AC-9 (Value sourcing: opponent chip, opponent fan)
- [ ] Finish a match → about 1.5 s after the last card, `result-panel` rises: places (shared places as 1, 2, 2, 4), names, cards left, your cards played, penalties passed, BLITZ! misses, `m:ss` time and turns → AC-13 (Value sourcing: result rows, your stats, match time)
- [ ] Tap `rematch-button` → a new deal starts in place with a different hand (new seed) → AC-13 (Value sourcing: restart seed)
- [ ] Tap `home-button` on a result → back to home → AC-13
- [ ] Deep link `exp://<Metro address>/--/match?seats=4&seed=42` twice → the same first hand both times; `seed=abc` or `seats=9` → a 4 seat match with a random seed → AC-1 (Value sourcing: seats, seed)

### Acceptance criteria coverage
- AC-1 → Commands 2; Device 1, 16 · AC-2 → Device 3, 12 · AC-3 → Commands 2; Device 4, 5 · AC-4 → Device 6 · AC-5 → Commands 2; Device 7, 8 · AC-6 → Device 9, 10 · AC-7 (lit and armed only) → Device 11 · AC-12 (swipe back only) → Device 2 · AC-13 → Commands 2; Device 13, 14, 15

## Build task 4: full interaction (added 2026-12-02)

_Steps for the flick, the BLITZ! states, the banner, the held draw tap, the two row hand and the 2 and 3 seat layouts, from AC-2 to AC-7 and AC-10 and the Value sourcing rows they touch. They add to the device steps above; `/check verify` runs these, `/test` locks the durable ones._

### Commands
- [ ] `pnpm check` → lint (zero warnings), Prettier and typecheck pass → all
- [ ] `npx jest src/render/table src/ui/match` → one row up to 12 cards and two rows at 13, strips at least `hand.minStrip` and every card on the table up to 60 cards, adjacent rows staggered by half a step; BLITZ! disabled, lit (not selected), armed (`selected` true), late ("call it now") with `blitz-countdown` only once the deadline is set; "Your turn" announced once per turn key → AC-3, AC-4, AC-7

### Device (iPhone 11, Expo Go, `pnpm start:go`)
- [ ] Flick a playable card up fast → it plays; drag one up slowly less than about a card's half height and let go → it springs back, nothing is sent; drag sideways across the hand → nothing plays → AC-5
- [ ] Flick a Prism up → the color picker opens (no play until a color is picked) → AC-5
- [ ] At 2 cards with one playable, tap BLITZ! → it holds its flare; with VoiceOver on it reads "BLITZ!, armed", selected; play → the `blitz` flag is sent (no penalty at 1 card) → AC-7 (Value sourcing: BLITZ! lit, `blitz` flag)
- [ ] Play to 1 card unarmed → the button pulses at once; a Magenta ring appears when your turn settles and drains in about 2 s; tap before it empties → BLITZ! is called, no penalty → AC-7 (Value sourcing: BLITZ! pulsing)
- [ ] Watch several turns → "Your turn" sweeps across once at each turn start, not again after you draw; VoiceOver announces "Your turn" → AC-4 (Value sourcing: turn banner)
- [ ] Turn on Reduce Motion, relaunch → the banner fades in place instead of sweeping, the BLITZ! pulse stops, the ring still drains → AC-4, AC-17
- [ ] Tap the draw pile while the card before your turn is still landing → you draw the moment your turn opens; tap Keep during the settle after a draw → nothing happens beyond a shake → AC-10
- [ ] Draw a playable card → it sits raised above its slot, on top of its neighbors, until you play or keep it → AC-6
- [ ] Deep link `exp://<Metro address>/--/match?seats=2` → one opponent at top center; `seats=3` → opponents top left and top right; play a few turns in each → AC-2

### Acceptance criteria coverage
- AC-2 → Device 9 · AC-3 → Commands 2 · AC-4 → Commands 2; Device 5, 6 · AC-5 → Device 1, 2 · AC-6 → Device 8 · AC-7 → Commands 2; Device 3, 4 · AC-10 → Device 7 · AC-17 (banner and pulse under Reduce Motion) → Device 6
