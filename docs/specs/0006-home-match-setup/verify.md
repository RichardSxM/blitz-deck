# Verify: Home & match setup · spec 0006 · updated 2026-12-03
_Steps derived from spec 0006 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual (iPhone, dev client on this branch)
- [ ] Cold launch the app → home shows, top to bottom: the glowing BLITZ DECK wordmark, the fan (Magenta 7 tilted left, a Cyan Prism in the middle on top, Lime +2 tilted right), the Rivals row, the Difficulty row, the hint line, and a full width Play at the bottom in thumb reach → AC-1
- [ ] Same cold launch → the cards rise and fan out one after another, then the wordmark lights, all done in about half a second; tap a chip during the animation and it responds at once → AC-7
- [ ] Play a match, come back home → the hero is already settled, no entrance plays again → AC-7
- [ ] Turn on Reduce Motion, kill and relaunch → the hero only fades in (no rise, no tilt animation); the settled frame looks the same as with full motion → AC-7
- [ ] Cold launch → Rivals 3 and Normal are lit, exactly one chip per row; tap Rivals 1, then Rivals 2 → only the tapped chip is lit each time → AC-2
- [ ] Tap Easy, Normal, Hard in turn → the hint changes with each ("Rivals slip up and forget to call BLITZ!", "A fair fight. Rivals watch the next player.", "Sharp rivals who track every hand."), and the chips and Play never shift up or down → AC-3
- [ ] Cold launch, tap Play once → a dealt 4 seat table; pause reads "Normal · 4 players" → AC-4
- [ ] Home, tap Rivals 1 and Hard, then Play → a 2 seat table; pause reads "Hard · 2 players" → AC-4
- [ ] Home, tap Rivals 2 and Easy, then Play → a 3 seat table; pause reads "Easy · 3 players" → AC-4 (value source: `seats` = rivals + 1, `difficulty` from the store)
- [ ] Mash Play as fast as you can → exactly one match opens; quit back home, Play works again on the first tap → AC-6
- [ ] With Rivals 1 and Hard lit, play to the end and tap Home on the result panel → the same chips are still lit → AC-5
- [ ] Same setup, Pause → Quit → confirm → home with the same chips lit → AC-5
- [ ] Android only: from a match, press the hardware back button → home with the same chips lit → AC-5
- [ ] Kill the app and relaunch → back to Rivals 3 and Normal → AC-5 (value source: cold launch defaults come from the store's initial state)
- [ ] Open the deep link `blitzdeck-dev://match?seats=2&difficulty=easy`, then Quit → home shows whatever was lit before the link, not Rivals 1 or Easy → AC-5
- [ ] Inside a match, Rematch and Restart → the same seat count and difficulty line as that match → AC-5
- [ ] Scroll below Play in the dev build → Open design gallery, Open render spike, Send Sentry test error and Throw test crash are there; no Play Easy, Normal or Hard buttons → AC-8
- [ ] With VoiceOver on, swipe through home → wordmark (heading), Rivals group with "1 rival", "2 rivals", "3 rivals" (the lit one reads selected), Difficulty group with Easy, Normal, Hard, the hint, then "Play, button"; the fan cards are never read → AC-9
- [ ] With TalkBack on (Android), change the difficulty → the new hint is announced → AC-3, AC-9
- [ ] Set the largest text size → chip labels stay on one line, the chips grow taller, nothing clips → AC-2
- [ ] Open the Design Gallery → the Choices panel shows a Rivals row and a Difficulty row that light on tap and flare on press → AC-2
- [ ] Pause any match → the table line still reads "<Level> · N players" with a capitalized level (now from `difficultyLabel`) → AC-3 value source

## Layout (simulator)
- [ ] iPhone SE (375 × 667) in a cloud simulator, production variant (preview build) → everything fits with no scrolling, the cards are the medium size, Play sits above the home indicator area → AC-1 (value source: `md` cards under 700 tall)
- [ ] A tall phone (844 or taller) → the cards are the large size → AC-1 (value source: `lg` cards at 700 tall or more)
- [ ] A production variant build → no dev block and no scrolling on home → AC-1, AC-8

## Commands
- [ ] `pnpm check` → lint, Prettier and typecheck all clean → all
- [ ] `npx jest src/stores src/ui/home src/ui/__tests__/ChoiceChips.test.tsx src/ui/__tests__/homeRoute.test.tsx src/ui/__tests__/homeRouteProduction.test.tsx` → all pass → AC-1 to AC-9
- [ ] `maestro test e2e/home.yaml` on a dev build → passes: defaults lit, Rivals 1 and Hard deal "Hard · 2 players", Quit keeps the chips → AC-2, AC-4, AC-5

## Acceptance-criteria coverage
- AC-1 composition: manual 1, layout 1 to 3, `HomeScreen.test` (hero cards, dev tools), `homeRouteProduction.test`
- AC-2 chips: manual 5, 20, 21, `ChoiceChips.test`, `HomeScreen.test`, Maestro flow
- AC-3 hint: manual 6, 19, 22, `HomeScreen.test` (hint per level)
- AC-4 Play deals: manual 7 to 9, `homeRoute.test`, Maestro flow
- AC-5 session memory: manual 11 to 16, `HomeScreen.test` (remount), `setupStore.test`, Maestro flow
- AC-6 one match per press: manual 10, `homeRoute.test` (burst, refocus, throwing push)
- AC-7 entrance: manual 2 to 4, `HomeScreen.test` (plan timings, once per process)
- AC-8 dev tools: manual 17, layout 3, `homeRoute.test`, `homeRouteProduction.test`
- AC-9 accessibility: manual 18, 19, `HomeScreen.test` (roles, labels, hidden fan), `ChoiceChips.test`
