# Verify: Combo chains & Blitz Meter · spec 0007 · updated 2026-12-03
_Steps derived from spec 0007 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones. Milestones append their steps as they land; so far only build plan task 1 (engine) is built._

## UI / manual
- (none yet: the Mode chip, slide gesture, meter and feedback arrive in build plan tasks 2 to 5)

## Commands
- [x] `npx jest src/engine/__tests__/golden.test.ts` → the 2, 3 and 4 seat Classic matches recorded before #8 replay to identical final state and events (only `engineVersion` differs, 1 → 2) → AC-1
- [x] `npx jest src/engine/__tests__/chains.test.ts` → runs up and down, sets of numbers, Skip, Reverse and Draw 2 sets (once per card), a Draw 2 set answering a stack, BAD_CHAIN for wraps, mixed shapes, wilds and Bombs, the validation order (NO_MATCH, COLOR_NOT_ALLOWED, MUST_ANSWER_PENALTY, TWIST_DISABLED, NOT_DRAWN_CARD), and `chainNext` cases all pass → AC-1
- [x] `npx jest src/engine/__tests__/meter.test.ts` → a chain fills length − 1, answering a stack fills 1, the cap holds at 5, `powerArmed` only with a character, `firePower` empties the meter and makes the next seat draw 1, and NO_POWER and METER_NOT_FULL are produced; `builtTwists()` is `{ chains: true, meter: true }` → AC-1, AC-3 (engine side)
- [x] `npx jest src/engine/__tests__/simulate.test.ts` → 1000 seeded Blitz matches at 2, 3 and 4 seats finish with cards conserved and `0 ≤ meter ≤ meterMax` after every move, inside the 10 s budget; `chainNext` agrees with `apply` on every walk; the property suite passes in both modes → AC-1, AC-2
- [ ] `pnpm test` (arena included) → the Classic arena suites from spec 0005 pass with no tuning change → AC-20 (early check, rechecked when bots chain)
- [ ] Vary the input: the golden replay must fail if a classic rule changes. Temporarily change `ENGINE_VERSION` to 3 and run the golden test → the version test fails, the replay tests still pass (only the version differs) → AC-1

## Acceptance-criteria coverage
- AC-1: covered by golden, chains, meter and simulate steps
- AC-2: covered by the simulate step
- AC-3: engine side only (`builtTwists()`), the mode wiring comes in task 2
- AC-20: early check only, owned by task 3
- AC-4 to AC-19, AC-21 to AC-23: not built yet

## Build plan task 2: Mode and a playable chain (added 2026-12-03)
_Run these on a dev build (EAS cloud build, a cloud simulator or your iPhone). They add to the sections above; nothing above changed._

### UI / manual
- [ ] On a fresh launch, Home shows a `Mode` chip row (Classic, Blitz) above Rivals with Blitz lit, and the whole screen fits a 375 × 667 iPhone without scrolling → AC-4
- [ ] Start a Blitz match and pause: the line reads "Blitz · <difficulty> · <n> players". Restart, and it is still Blitz → AC-5
- [ ] Holding a run (for example a5 a6 a7 on an a4), press a5, slide across a6 and a7, and lift: all three play as one move in that order, a7 lands on top, and they fly out 90 ms apart → AC-6, AC-7, AC-10
- [ ] During a slide, cards that can extend the chain read as playable, collected cards read as selected, and a card that cannot join stays as it was and is not played → AC-6
- [ ] Slide forward, then back onto the second to last card: the last card drops out of the chain → AC-6
- [ ] Start a slide, drag below the front row, then lift: nothing plays → AC-7
- [ ] A quick flick on one card still plays just that card, with no chain started → AC-6
- [ ] Try to slide while your turn settles, during the drawn card decision, and on a bot's turn: nothing happens → AC-8
- [ ] In Blitz your meter shows beside BLITZ! and fills after a chain; in Classic there is no meter, sliding does nothing, and taps work as before → AC-12, AC-3

### Commands
- [x] `npx jest src/match/__tests__/chainMap.test.ts` → the chain map agrees with `chainNext` on 500 seeded Blitz turns and the handcrafted cases → AC-9
- [x] `npx jest src/match/__tests__/runnerChains.test.ts` → mode rules, map publishing only on your `choose` turn, `playChain` order, the shake and breadcrumb on a rejection, nothing held off turn → AC-3, AC-7, AC-8, AC-9
- [x] `npx jest src/render/table/__tests__/handSlide.test.tsx src/render/table/__tests__/timelineChains.test.ts` → slide, drop back, cancel, off in Classic and off outside `choose`; the 90 ms stagger and its compression → AC-6, AC-7, AC-8, AC-10
- [x] `npx jest src/match/__tests__/paramsBudget.test.ts src/ui` → `mode` parsing (invalid means classic), the chain budget, the Home Mode row, the table line, the meter only in Blitz → AC-4, AC-5, AC-10, AC-12

### Value sourcing
- `mode`: Home chip → route param `mode` → `parseMatchParams` → `MatchSetup.mode` (spec AC-3, AC-5)
- Blitz twists: `builtTwists()` from the engine (AC-3)
- Chain links and starters: `chainNext` on your view, with each card standing in as the top card for its own links (AC-9, see the build note)
- Stagger: `CHAIN_STAGGER_MS = 90` in `src/match/budget.ts` (AC-10)
- `slideStart` 12 and `cancelDrop` 36: `hand` tokens in `src/ui/theme/tokens.ts` (DESIGN.md update owed in task 4)
- Meter value and max: `view.meter` and `rules.meterMax` (AC-12)

### Coverage after task 2
- AC-3 to AC-10, AC-12: built, device checks above still owed
- AC-11 (arming with exactly 1 card left): task 4

## Build plan task 3: Bots chain (added 2026-12-03)
_These add to the sections above; nothing above changed. The commands run anywhere; the device check needs a dev build._

### UI / manual
- [ ] Play a Blitz match at Normal with Volt seated: when Volt holds two or more Skips, Flips or +2s that it can play, it usually plays them as one set; no bot chain is longer than 3 cards at Normal, or longer than 2 at Easy → AC-18, AC-21

### Commands
- [x] `npx jest src/bots/__tests__/chains.test.ts` → chain candidates in the AC-18 order (runs up then down per starter, then set groups with the first legal play, middle in hand order and each distinct last card), the Easy cap of 2 and no cap at Hard, repeats by face and color dropped, only answering sets under a penalty (taking the stack scores minus its amount), no chains in a drawn decision or in Classic, chain candidates counted in think time → AC-18
- [x] same file → chain scoring: last card terms once, `attack` and `actionSet` per card, `chainCard × (n − 1)`, `numberChain`, `goOut` on emptying the hand, an even number of Flips scored as no Flip, every card's points; BLITZ! armed for a chain that leaves exactly 1 card and not for one that leaves more → AC-19
- [x] `npx jest src/bots/__tests__/arena.test.ts` (about 4 minutes) → the Classic legality, win rate and fingerprint suites pass with no Classic tuning change → AC-20
- [x] same file, `Blitz arena` → 9000 Blitz matches (pinned to chains and meter) finish with no rejected move and no chain past the cap; at Normal Volt leads `actionSetRate` by at least 1.5× and Nova leads `numberChainShare` by at least 1.2×; Hard's mean chain length is at least Easy's → AC-21
- [x] `npx jest src/match/__tests__/arenaParity.test.ts` → the runner and the arena still make the same moves with the new `botThinkMs(id, difficulty, v, rng)` → AC-20
- [x] Vary the input: `ARENA_MEASURE=blitz npx jest arenaMeasure` → prints the sweep; expect about Volt 2.2× and Nova 1.35× at Normal, Easy mean exactly 2.0 → AC-21

### Value sourcing
- Bot chain candidates and order: `chainNext` on the bot's own view, ordered per AC-18 in `src/bots/policy.ts` (`chainCandidates`)
- Bot chain cap: `SKILLS[difficulty].chainCap` (Easy 2, Normal 3, Hard null)
- Bot chain score: `STYLES[personality]` chain weights (tuned values and the sweep that set them are noted at the top of `src/bots/tuning.ts`)
- Bot BLITZ! flag: rolled when `hand.length − cards.length === 1`, which in Classic is the 2 card hand rule exactly
- Arena stats: `countChains` in `src/bots/arena.ts`, from `candidates(v, seatSkills[seat])` and the move

### Coverage after task 3
- AC-18 to AC-21: built and tested; the device check above is still owed
- AC-11, AC-13 to AC-17: task 4 · AC-22, AC-23: task 5

## Build plan task 4: Feel and HUD (added 2026-12-03)

### UI / manual
_On the iPhone dev build, Blitz, 4 players, unless a step says Classic._
- [ ] With 3 cards that hold a 2 card run, BLITZ! lights on your `choose` turn; arm it, play the run, and you are safe at 1 card. With 3 cards and only singles it stays dark. Classic keeps the 2 card rule → AC-11
- [ ] Each rival chip shows `meterMax` pips: lit ones filled Magenta, the rest hollow, pulsing while full. VoiceOver reads "Volt, Aggro, 5 cards, meter 3 of 5, their turn". Classic chips have no pips → AC-13
- [ ] A 2 card chain shows "COMBO x2" (Cyan) and one beat of that seat's meter glow; 3 cards a larger "COMBO x3" (Amber) plus a spark from the discard; 4 or more "BLITZ CHAIN xN" (Magenta), a Magenta table edge flash and the largest burst. A rival's chain does the same from its chip, smaller → AC-14
- [ ] With Reduce Motion on, every tier is a short fade in place: no pop, no rise, no particles, no flash → AC-14
- [ ] On your Blitz turn only chain starters show the dashed linked edge; none in Classic, off turn, in `drawnDecision`, or while a chain is being collected → AC-15
- [ ] With VoiceOver: on a starter pick "Start chain", then "Add to chain" on each next card (hear "Chain, 2 cards" and so on), then "Play chain": the cards fly in order. "Cancel chain" sends nothing → AC-16
- [ ] The Blitz result panel shows "Longest chain" (1 if you played only singles); Classic has no such line → AC-17

### Commands
- [x] `npx jest src/ui/match/__tests__/chainFeel.test.tsx src/render/table/__tests__/handChainFeel.test.tsx` → 29 pass → AC-11, AC-13 to AC-17

### Value sourcing
- BLITZ! lit: `view.hand.length` and `ChainMap.longestPlay` (`src/match/blitzRule.ts`, shared by the button and `tapBlitz`). Vary a 3 card hand with and without a run (AC-11)
- Rival pips: `view.seats[i].meter` (AC-13)
- Feedback tier and origin: `cardsPlayed.cards.length` and its `seat`; yours rises from the discard, a rival's from its chip (AC-14)
- Chain hint: `ChainMap.starters` (AC-15)
- Result line: `matchOver` stats `longestChain` for seat 0, null in Classic (AC-17)

### Coverage after task 4
- AC-11, AC-13 to AC-17: built and unit tested, device checks above still owed
- AC-22, AC-23: task 5

## Build plan task 5: Proof (added 2026-12-03)

The tests and the Maestro flow are written. The steps below need your iPhone 11, so task 5 stays open until you run them.

### Commands
- [x] `npx jest src/match/__tests__/runnerChains.test.ts` → 13 pass, including BLITZ! with 3 cards and a 2 card chain (armed chain leaves you safe at 1) and "Longest chain" in Blitz but null in Classic → AC-11, AC-17
- [ ] `maestro test e2e/chains.yaml` once a dev build exists (#20), or with the Expo Go line in its header → passes: Blitz chip checked, meter and rival pips show, the a5 hint shows on seed 3, one swipe right plays a chain and the meter leaves 0 → AC-4, AC-6, AC-12, AC-13, AC-15

### Device
- [x] Perf mode (`pnpm start:go:perf`): play a 4 seat Blitz match that includes at least one 4 card chain (a run or a set of 4), then pause and read the jank readout → under 1% janky frames. Write the fps and janky share here → AC-22 (2026-12-03: confirmed by you on the iPhone)
- [x] In that match, the 4 card burst looks no bigger than the win burst, and nothing stutters while you slide → AC-22 (2026-12-03: confirmed by you on the iPhone)
- [x] Playtest: play at least 3 Blitz matches. Confirm runs and sets slide reliably, cancel works, the feedback clearly grows from 2 to 4 cards, and Volt chains actions more than the other two. Write your notes here → AC-23 (2026-12-03: confirmed by you on the iPhone)
- [ ] Impeccable critique of the chain feedback and the Mode row. Deferred until the new Mac can run an iOS simulator, like spec 0004's → product bar

### Notes
- Maestro cannot fire custom accessibility actions, so the flow makes its chain with a swipe. The "Start chain, Add to chain, Play chain" path (AC-16) is proven by `handChainFeel.test.tsx` and by the VoiceOver step under task 4.

### Verify status (2026-12-03)
- `/check verify` ran every command step above on the 2015 Mac: all passed (37 suites, 358 tests; arena 10 of 10; the Blitz sweep gave Volt 2.24×, Nova 1.35× at Normal, Easy mean 2.000; `pnpm check` clean).
- You confirmed the task 2, 3 and 4 UI steps on your iPhone 11 in Expo Go. They stay unticked on purpose: the full on screen verify runs on the new MacBook, together with the 375 × 667 layout (iPhone SE simulator), `maestro test e2e/chains.yaml` and the Impeccable critique. Scope #8 `Verify it` stays open until then.
- Not run yet: the `ENGINE_VERSION` change check under task 1 (it needs a temporary code edit) and the full `pnpm test` step.

### Coverage after task 5
- AC-1 to AC-21: built and tested; device checks under tasks 2 and 4 still owed
- AC-22, AC-23: waiting on the device steps above
