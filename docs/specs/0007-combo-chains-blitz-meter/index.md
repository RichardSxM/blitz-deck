# 0007. Combo chains and the Blitz Meter

**Date**: 2026-12-03
**Status**: In Progress

## Summary

This spec turns on the first two twists. Chains let you play a run or a set of cards in one press and slide across your hand, and every chain fills your Blitz Meter with neon feedback that grows with the chain. A new Mode chip on Home picks Classic (Release 1, unchanged) or Blitz (every twist built so far, on by default). Bots learn to chain in their own styles, and the meter fills and pulses when full but fires nothing until characters arrive in #9.

## Requirements

**User stories**:
- As a player, I want to slide my thumb across my hand to play a whole run or set at once, so that big turns feel fast and flashy.
- As a player, I want to see my meter and my rivals' meters fill with escalating feedback, so that long chains feel rewarding and I can read the table.
- As a player, I want to choose Classic or Blitz on Home, so that I can play the plain game or the twisted one.
- As a player, I want each bot to chain in its own style, so that rivals stay distinct in Blitz.
- As a screen reader user, I want to build chains without sliding, so that chains are not a sighted only advantage.

**Acceptance criteria**:

*Engine*
- **AC-1**: Chain and meter rules. The `chains` and `meter` twist slots are `built: true`, and spec 0002 AC-19 and AC-20 hold exactly as written there, including `firePower`, the `test.surge` power and its errors (`METER_NOT_FULL`, `NO_POWER`). `chainNext` returns every legal extension, and spec 0002 AC-18 (hints agree with rules) holds for chains. `ENGINE_VERSION` goes up by one. A classic match replays move for move exactly as before: a golden Classic replay (seed plus moves recorded before this build, with its final state and events) is checked in and must replay identically.
- **AC-2**: Simulation. With chains and meter on, `simulate`'s random legal policy extends its play through `chainNext` half the time at each step. 1000 seeded matches at 2, 3 and 4 seats all reach `phase: 'over'` with no rejected move, card conservation after every move, and `0 ≤ meter ≤ meterMax` throughout, inside the existing 10 second Jest budget.

*Mode*
- **AC-3**: Modes. `MatchMode` is `'classic' | 'blitz'`. Classic resolves `resolveRules('classic', { seats })`, unchanged. Blitz resolves `resolveRules('classic', { seats, twists: builtTwists() })`, where the engine's `builtTwists()` turns on every twist whose slot is built (chains and meter now; the others join on their own when their slots flip). Every seat's `characterId` is null in both modes until #9.
- **AC-4**: Home Mode chip. A third chip row, `Mode` (`Classic · Blitz`, testIDs `mode-classic`, `mode-blitz`), sits above Rivals. A cold launch lights Blitz. It follows spec 0006 AC-2, AC-5 and AC-9 like the other rows (one lit chip, session memory, `radiogroup` and `radio` roles, labels "Classic" and "Blitz"). Play pushes `mode` with `seats` and `difficulty`. In the production variant Home still fits 375 × 667 with no scrolling.
- **AC-5**: Route and table line. `/match` accepts `mode=classic|blitz`. A missing or invalid value means `classic`. Restart and Rematch keep the mode. The pause overlay line leads with it ("Blitz · Hard · 4 players", "Classic · Normal · 2 players"). The Sentry report's `setup` carries `mode`.

*Chain gesture*
- **AC-6**: Slide to chain. In Blitz, on your turn in stage `choose`, pressing a playable card and moving sideways at least `hand.slideStart` (12 design units) before the upward flick starts begins a chain with that card. A press on a card that is not playable never starts a slide. As your thumb passes over any hand card (either row), the card joins if it legally extends the chain; other cards are ignored. Where cards overlap, the card drawn on top wins (the later card in display order, and the front row where rows overlap), the same pick a tap gets today. Moving back onto the second to last collected card drops the last one (with 2 collected, moving back onto the first leaves 1). Collected cards show `selected`, cards that would extend the chain show `playable`, and the rest show `rest`. Tap and upward flick on one card work exactly as today.
- **AC-7**: Release and cancel. Lifting with 2 or more cards collected plays them in the order collected (the first collected goes first, the last lands on top and sets the active color), stamped at the lift as in spec 0004 AC-16. Lifting with 1 card collected (including a slide that never left the first card) acts as a tap on it (a Prism opens the color picker). Moving the thumb more than `hand.cancelDrop` (36 design units) below the center of the lowest hand row before lifting cancels: the cards drop back and no move is sent. It is measured from the lowest row, not the touch start, so sliding from the back row onto the front row (40 units lower) never cancels. Pause during a slide cancels it, and so does any change to `view.hand` or the stage leaving `choose` while sliding.
- **AC-8**: Where chains are not allowed. A slide does nothing outside your `choose` stage: during `awaitingSettle` (the held tap of spec 0004 AC-10 stays single card only), in `drawnDecision` (the drawn card plays alone), and on others' turns. Under a pending penalty only cards that answer it can be collected (a set of Draw 2s on a Draw 2 stack). Classic has no slide. A chain the engine unexpectedly rejects shakes its first card and leaves a Sentry breadcrumb, like a single card.
- **AC-9**: Chain map. Each time the runner publishes with you as current seat in `choose` and chains on, it publishes a `ChainMap` built from `chainNext` (else `null`). `links` holds an entry for every card in your hand: for each card `c`, `chainNext(view, [c])` is sorted by face, so a card of the same color whose number is one higher goes to `runUp`, one lower to `runDown`, and anything else (same number, or same colored action type, including a second copy of the same card) to `set`. `longestPlay` is the larger of the longest run walk and the largest set group that holds a starter (1 if no starter). The map must agree with the engine: the test walks every run in full and checks each set group by closure (each member reaches every other unused member, for each length up to the group size in one fixed order), never every ordering, so it stays linear. The slide extends chains on the UI thread from the map alone, with no JS round trip per card.
- **AC-10**: Chain flight. A chain's cards fly to the discard in play order, each starting 90 ms after the one before, the last one landing on top. The `cardsPlayed` budget is `360 + 90 × (n − 1)` ms for `n` cards, still compressed by the 2000 ms batch cap (spec 0004 AC-9). The stagger applies to `cardsPlayed` only; every other event in the batch (`meterChanged`, the `cardDrawn` of a +2 set, and so on) keeps its existing budget, and compression scales the whole batch as today. `meterChanged` adds no budget (its fill runs alongside the flight).

*BLITZ! with chains*
- **AC-11**: Arming. In Blitz the BLITZ! button lights on your `choose` turn when some legal play leaves exactly 1 card: `hand.length ≥ 2` and `longestPlay ≥ hand.length − 1`, where `longestPlay` is the longest chain in the `ChainMap` (1 when only singles are playable). Arming, the late call and the penalty otherwise work as in spec 0004 AC-7. Classic keeps the 2 card rule.

*Meter and feedback*
- **AC-12**: Your meter. In Blitz the HUD shows a `BlitzMeter` (testID `blitz-meter`, `max` = `rules.meterMax`, value = `view.meter`) above your hand beside BLITZ!. It fills on `meterChanged` with the existing `BlitzMeter` stagger (40 ms per cell) and pulses while full. There is no fire control, and `firePower` is never sent. Classic renders no meter: the HUD hides it by `MatchStoreState.mode`, even though the view still carries `meter: 0`. The arming of BLITZ! reads its armed state when `runner.playChain` reaches JS.
- **AC-13**: Rival pips. In Blitz each opponent `PlayerChip` shows a compact strip of `meterMax` pips lit to `view.seats[i].meter`, pulsing while full. Its accessibility label adds the meter ("Volt, Aggro, 5 cards, meter 3 of 5, their turn"). Classic chips are unchanged.
- **AC-14**: Escalating feedback. On every `cardsPlayed` of 2 or more cards: 2 cards show a "COMBO x2" callout and a quick glow on that seat's meter; 3 cards show a larger "COMBO x3" callout plus a particle spark from the discard; 4 or more show "BLITZ CHAIN xN", a table edge flash and the largest burst. Callout scale per tier starts at 1.0, 1.25 and 1.5. Your callouts rise from the discard; an opponent's rise from its chip, using the same tiers at 0.6 of the callout scale and particle count. The 2 card glow is one play of the meter's existing full pulse glow; the edge flash is a 200 ms ramp of the table vignette to Hot Magenta and back. Callouts in one batch play in event order. All strings come from the `names` tokens (`combo`: "COMBO x{n}", `blitzChain`: "BLITZ CHAIN x{n}"), and every number above is a token. Effects follow spec 0003's tier rules, and callouts are announced politely to screen readers. With Reduce Motion on, every tier is a short fade with no particles and no flash. The feedback runs inside the chain's flight budget and adds no settle time.
- **AC-15**: Chain hint. In Blitz on your `choose` turn, playable cards listed in `ChainMap.starters` (those that can begin a chain of 2 or more) show a linked glow edge on top of `playable`. It is never shown in Classic, off turn, or when the map is null.

*Accessibility and results*
- **AC-16**: Chains without sliding. In Blitz, each starter card offers the accessibility action "Start chain". While a chain is being built, each card that would extend it offers "Add to chain", and every collected card offers "Play chain" and "Cancel chain". "Play chain" sends the same runner call as a lift. The chain in progress lives in the Hand component's own state, walks the same `ChainMap` as the slide, is announced ("Chain, 3 cards"), and clears on the same events that cancel a slide. Cards that are none of starter, extender or collected offer no chain action.
- **AC-17**: Result line. In Blitz the result panel adds "Longest chain" for you, showing the `matchOver` stats value `longestChain` as is (1 when you played only singles, 0 when you played no card). `ResultSummary.longestChain` is null in Classic, and the line is not rendered.

*Bots*
- **AC-18**: Chain candidates. In Blitz, in `choose`, bots add chain candidates after the single cards and before `draw`. They are built by calling `chainNext` on the bot's own view (no copy of the run and set rules in `src/bots/`), in this fixed order:
  1. For each starter in hand order: the run going up, at each length from 2 to the cap (shortest first), then the run going down the same way.
  2. Then each set group (ordered by its first card in hand order), at each length from 2 to the cap (shortest first), then each distinct possible last card by face and color (in hand order). The pool is the group's cards in hand order. The first card is the first legal play in the pool other than the last card. The middle is the next pool cards in order, skipping the first and last, until the length is reached.
  3. Any candidate with the same face and color sequence as an earlier one is dropped.

  The cap is the new skill dial `chainCap`: Easy 2, Normal 3, Hard no cap. There are no chain candidates in `drawnDecision`. Under a penalty the same steps run, so only answering sets appear (`chainNext` allows nothing else) and the cap still applies; taking the stack still scores `−penalty.amount`. Think time counts candidates as today (up to 5 extra). This order fixes Pixel's noise draws, the slip pick and tie breaks (spec 0005, *Decision procedure*).
- **AC-19**: Chain scoring. A chain scores:
  - its last card's single card terms, each once: resulting color, `colorChange`, `number`, `answer`, and `shed` counting only cards outside the chain;
  - `attack` once per attack card in it (so Nova's −2 counts per +2 in a +2 set);
  - awareness terms once, judged on the seat the chain's effect hits (`seatAfter(current, 1)` for Skip and +2 sets). An even number of Flips scores as no Flip (no attack, no redirect), and an odd number as one Flip. Nova's hold lift is added once. *Shed points* uses the points of every card in the chain;
  - `chainCard × (n − 1)`, plus `numberChain` when every card is a number, plus `actionSet × n` for a set of colored actions;
  - `goOut` (+10, all personalities) when the chain empties the hand.

  Starting weights: Volt `chainCard` +2, `numberChain` 0, `actionSet` +1.5; Nova +1, +1.5, 0; Pixel +0.5, 0, 0 (its noise and `colorChange` drive its whims). `goOut` applies to chain candidates only, so Classic scoring is untouched. The tuning table may change freely to pass AC-21; the tests never change to fit the numbers.
  BLITZ! flag: in Blitz a bot rolls `nextFloat(rng) >= blitzMiss` for any play that leaves exactly 1 card (single or chain), at the same point in its RNG order as today. Classic keeps the `hand.length === 2` rule exactly.
- **AC-20**: Classic untouched. In Classic, bots make exactly the same moves at the same `at` as before this feature. The existing arena suites (spec 0005 AC-4, AC-11, AC-12) pass with no tuning change.
- **AC-21**: Blitz arena. These suites pin the twists to `{ chains: true, meter: true }` explicitly (not `builtTwists()`), so their numbers keep their meaning when later twists land. Over 1000 seeds × 3 difficulties × 2, 3 and 4 seats, no bot move is rejected and every match finishes. No Easy chain is longer than 2 and no Normal chain longer than 3. Style stats are counted in the arena (not in the engine's `SeatStats`). An **action set** is a play of 2 or more colored actions of one type (Skip, Flip or +2), including +2 sets that answer a stack. Slipped moves count, and a zero denominator fails the test. At Normal, on 4 seat all bot tables over 1000 seeds (every seat a bot, seat assignment as spec 0005 AC-12):
  - Volt leads `actionSetRate` at least 1.5× either other. Denominator: its `choose` decisions where an action set was among its candidates (so within the Normal cap of 3). Numerator: those where it played one.
  - Nova leads `numberChainShare` at least 1.2× either other. Denominator: all its chain plays. Numerator: those made only of numbers.
  - On the same 1000 seeds at Easy and at Hard (all personalities pooled), the mean cards per chain play at Hard is at least the mean at Easy.

  The 1.5× and 1.2× margins are confirmed by a measuring sweep before tuning (as spec 0005 did). Tuning may change only `chainCard`, `numberChain`, `actionSet`, `goOut` and `chainCap`; the Classic weights stay fixed (AC-20).

*Proof*
- **AC-22**: Smoothness. On the iPhone 11 in `pnpm start:go:perf`, a 4 seat Blitz match including at least one 4 card chain burst shows under 1% janky frames on `JankMonitor`. The spark and burst stay within spec 0003's effect tier particle limits (the 4 card burst at most the win burst's count for the current tier). Hit testing and chain collection run in worklets on the UI thread; only the finished play (and accessibility actions) cross to JS.
- **AC-23**: Playtest. You play at least 3 Blitz matches on the iPhone and confirm: runs and sets slide reliably, cancel works, the feedback visibly escalates from 2 to 4 cards, and Volt chains actions more than the other two.

## Decision

**Chosen option**: Option 1: a press and slide chain gesture driven by a precomputed chain map, behind a Classic or Blitz mode chip, with bots chaining through new scored candidates.

The runner builds a small `ChainMap` from the engine's `chainNext` on each of your turns, the hand's pan gesture walks it on the UI thread, and a lift sends one `play` move with all the cards. Blitz mode switches on whatever twists are built, so later twists need no new Home control.

**Implementation skills**:
- `expo-animation` (`expo/skills`, `.agents/skills/expo-animation/`): the pan gesture, its handoff with the existing flick, staggered flights, press feedback.
- `reanimated-skia-performance` (`andreev-danila/skills`, `.agents/skills/reanimated-skia-performance/`): shared values for the slide and map, jank checks. Use only what fits Reanimated 4.7, worklets 0.13 and Skia 2.14.
- `react-native-skia` (`tristanmanchester/agent-skills`, `.agents/skills/react-native-skia/`): the spark and burst particles, the table edge flash.
- `game-ui-ux` (`gamedev-skills/awesome-gamedev-agent-skills`, `.agents/skills/game-ui-ux/`): meter and pip placement in the HUD, event driven feedback.
- `impeccable` (`pbakaus/impeccable`, `.agents/skills/impeccable/`): critique of the chain feedback and Mode row.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

### Data model sketch (confirmed)

All plain JSON in memory. Nothing is persisted.

| Entity | Fields | Lives in | Notes |
|---|---|---|---|
| `MatchMode` | `'classic' \| 'blitz'` | `src/match/params.ts` | |
| `SetupValues` (extended) | adds `mode: MatchMode` | `src/stores/setupStore.ts` | cold launch `'blitz'`; adds `setMode` |
| `MatchParams` (extended) | adds `mode: MatchMode` | `src/match/params.ts` | missing or invalid → `'classic'` |
| `MatchSetup` (extended) | `preset: 'classic'` is replaced by `mode: MatchMode` (required) | `src/match/runner.ts` | resolves rules per AC-3 |
| `ChainMap` | `starters: CardId[]`, `links: Record<CardId, { runUp: CardId[]; runDown: CardId[]; set: CardId[] }>`, `longestPlay: number` | `src/match/chainMap.ts` | links cover every card in your hand; built from `chainNext` |
| `MatchStoreState` (extended) | adds `mode: MatchMode`, `chainMap: ChainMap \| null` | `src/stores/matchStore.ts` | meters come from the published view (`view.meter`, `view.seats[i].meter`) |
| `ResultSummary` (extended) | adds `longestChain: number \| null` | runner | null in Classic |
| `SkillDials` (extended) | adds `chainCap: 2 \| 3 \| null` | `src/bots/tuning.ts` | Easy 2, Normal 3, Hard null |
| `StyleWeights` (extended) | adds `chainCard`, `numberChain`, `actionSet`, `goOut` | `src/bots/tuning.ts` | starting values in AC-19 |
| Arena style stats (extended) | adds `actionSetCandidates`, `actionSetPlays`, `chainPlays`, `numberChainPlays`, `chainCards` per personality | `src/bots/arena.ts` | counted by the arena, never by the engine |
| Tokens | `hand.slideStart` (12), `hand.cancelDrop` (36, below the lowest row's center), chain flight stagger (90), callout scale per tier (1.0, 1.25, 1.5), opponent scale (0.6), edge flash (200 ms), `names.combo` and `names.blitzChain` | `src/ui/theme/tokens.ts` and `docs/DESIGN.md` | the drift test keeps both in step |

### Walking the chain map

The slide holds `chain: CardId[]` in a shared value. Next legal cards:
- `chain.length === 0`: `starters` plus every other playable card (a single).
- `chain.length === 1`: `links[c].runUp ∪ links[c].runDown ∪ links[c].set` for the first card `c`.
- `chain.length ≥ 2`: the kind is fixed by the second card (in `runUp`, `runDown` or `set` of the first). Next = `links[last][kind]` minus cards already collected.

`longestPlay` and the agreement test follow AC-9 (runs walked in full, sets checked by group, never every ordering).

### State transitions

- Slide: `idle → pressing` (touch on a playable card) `→ chaining` (sideways ≥ `slideStart`) `→ played` (lift, 2+ cards) `| tapped` (lift, 1 card) `| cancelled` (drop ≥ `cancelDrop`, pause, turn change). `pressing → flick` (upward first, unchanged).
- Accessibility chain: `none → building` ("Start chain") `→ played` ("Play chain") `| none` ("Cancel chain", turn change).
- Meter display: `filling` (value < max) `↔ full` (value = max, pulsing). It never empties in this feature (no power fires).

### API surface

| Function | Inputs | Output / effect | Called by | Errors |
|---|---|---|---|---|
| `builtTwists()` (`src/engine`) | none | `Partial<Twists>` with every built slot set to true | `src/match/` | none |
| `buildChainMap(view)` (`src/match/chainMap.ts`) | your `PlayerView` | `ChainMap` | runner publish | none (pure) |
| `runner.playChain(cardIds, stampMs)` | collected ids in order, JS stamp | one `play` move with `cards` and the armed `blitz` flag; 1 card goes the `tapCard` path | `render/table` Hand, accessibility actions | not your `choose` turn → ignored, no hold; engine reject → shake first card plus breadcrumb |
| `parseMatchParams` (extended) | adds `mode` | `MatchParams` with `mode` | `/match` route | invalid → `classic` |
| `PlayerChip` (extended) | adds optional `meter`, `meterMax` | pip strip and label | `render/table` Opponents | absent → no pips (Classic) |
| bot `candidates(v, dials)` (extended) | view, skill dials | singles, chains (AC-18), draw, keep | bot policy | none (pure) |

### Value sourcing

| Action | Value | Source |
|---|---|---|
| Home Play | `mode` | `setupStore.mode` (Mode chip) |
| `/match` start | ruleset | `mode` param → AC-3 (`resolveRules` plus `builtTwists()`) |
| `/match` start | `characterId` per seat | null for all seats (until #9) |
| slide | legal next cards | `ChainMap` from `chainNext(view, chain)` via the runner |
| slide | collected order, top card | the order the thumb passed cards (AC-7) |
| chain play | `at` | JS stamp at lift (spec 0004 AC-16) |
| chain play | `blitz` flag | the armed state of the BLITZ! button |
| BLITZ! lit | can a play leave 1 card | `view.hand.length` and `ChainMap.longestPlay` (AC-11) |
| chain flight | stagger, budget | 90 ms token; `360 + 90 × (n − 1)` in `src/match/budget.ts` |
| feedback tier, callout | chain length, seat | `cardsPlayed.cards.length` and its `seat` |
| your meter | value, max | `view.meter`, `view.rules.meterMax` |
| rival pips | value per seat | `view.seats[i].meter` |
| meter full pulse | full | `meter === meterMax` (not `powerArmed`, which stays false while `characterId` is null) |
| chain hint glow | starter cards | `ChainMap.starters` |
| result line | longest chain | `matchOver` stats `longestChain` for seat 0, shown as is |
| slide cancel | cancel line | lowest hand row's center from `layout.ts` plus `hand.cancelDrop` |
| feedback | strings, scales, flash | `names.combo`, `names.blitzChain` and the tier tokens |
| bot chain candidates | legal chains, order | `chainNext` on the bot's own view, ordered per AC-18 |
| bot BLITZ! flag | when to roll | the play leaves exactly 1 card (Blitz); `hand.length === 2` (Classic) |
| arena stats | counts | arena counters on each bot decision (AC-21) |
| pause line | mode word | `MatchStoreState.mode` |
| bot chain cap | max length | `SKILLS[difficulty].chainCap` |
| bot chain score | weights | `STYLES[personality]` (AC-19) |

### Key invariants

- Classic behavior, engine and bots, is unchanged move for move (AC-1, AC-20).
- The slide never sends a chain the map didn't allow; the engine stays the judge (a rejection shakes, never breaks the match).
- `render/` and `ui/` never import `bots/` or call `chainNext`. They read the `ChainMap` from the store and send moves through `runner.playChain`.
- Collection logic runs on the UI thread from the map. Collected and playable card states are discrete changes, so they may flow through React state; no per frame motion does.
- At most one chain in progress (slide or accessibility) at a time, and it never survives a turn change.
- In this feature `firePower` is never sent and `characterId` is always null.

### Security model

No accounts, network or stored data. Fairness only: the `ChainMap` is built from `view(state, 0)` alone, so it reveals nothing about other hands. Rival pips read only the public `view.seats[i].meter`. Bots read only their own view, as in spec 0005.

### Configuration required

None. No env vars, keys or new packages.

### Critical test scenarios

- Happy path: seeded Blitz match, you hold a5 a6 a7; a slide over all three sends one play `[a5, a6, a7]`, a7 lands on top, your meter goes 0 → 2 and "COMBO x3" shows. Verifies **AC-6**, **AC-7**, **AC-12**, **AC-14**.
- Map agrees with engine: for 500 seeded Blitz turns, every reachable walk of the `ChainMap` matches `chainNext`. Verifies **AC-9**.
- Cancel: slide two cards then drop past `cancelDrop` below the lowest row, no move is sent and the cards return to rest; with a two row hand, sliding from the back row onto the front row does not cancel. Verifies **AC-7**.
- Golden replay: the recorded Classic match replays to the identical state and events. Verifies **AC-1**.
- Blocked: a slide during `awaitingSettle` and in `drawnDecision` sends nothing; a held tap still applies. Verifies **AC-8**.
- BLITZ!: with 3 cards and a 2 card run playable, the button lights; arm it and play the run, you are safe at 1 card. Verifies **AC-11**.
- Classic: the existing arena suites pass with no tuning change, and a recorded classic replay is identical. Verifies **AC-1**, **AC-20**.
- Bots: Easy never chains past 2 and Normal past 3; Volt leads `actionSetRate`. Verifies **AC-18**, **AC-21**.
- Accessibility: "Start chain", "Add to chain", "Play chain" sends the same move as the slide. Verifies **AC-16**.

## Build plan

Skateboard: the first slice makes chains playable end to end on your iPhone, then bots, then feel.

1. [x] **Engine twists.** Build `chains.ts` and `meter.ts` per spec 0002 AC-19 and AC-20 (run and set validation, action sets, `chainNext`, meter fills, `firePower`, `test.surge`), flip both slots to `built: true`, export `builtTwists()`, bump `ENGINE_VERSION`, record the golden Classic replay before any engine change, extend the random legal policy and the property suite with chains on, and add tests for the 7 error codes now reachable (spec 0002 verify notes). Satisfies **AC-1**, **AC-2**.
2. [x] **Mode and a playable chain.** `MatchMode`, `setupStore.mode`, the Mode chip row, `parseMatchParams` and `MatchSetup.mode`, rules per mode, `buildChainMap` with its walk test, `runner.playChain`, the press and slide pan on `Hand` (collect, drop back, lift plays, slide down cancels, flick and tap untouched), the staggered chain flight and budget, the pause line and Sentry `mode`, and a plain `BlitzMeter` in the HUD. Chains are playable against today's bots on your iPhone. Satisfies **AC-3** to **AC-10**, **AC-12**.
3. [x] **Bots chain.** `chainCap`, the new weights, chain candidates and scoring in `src/bots/`, the Blitz BLITZ! flag rule, the arena counters, a measuring sweep to confirm the AC-21 margins, then the Blitz legality and fingerprint suites, and a check that the Classic arena suites pass with no tuning change. Tune only the allowed chain weights until AC-21 passes. Satisfies **AC-18** to **AC-21**.
4. [x] **Feel and HUD.** Rival pips on `PlayerChip`, the meter fill and full pulse, the three feedback tiers (callouts, spark, burst, edge flash, Reduce Motion fades), the chain hint glow, the BLITZ! arming rule, "Longest chain" on the result panel, and the accessibility chain actions. Add the new tokens, strings and visuals to `docs/DESIGN.md` and `tokens.ts`. Satisfies **AC-11**, **AC-13** to **AC-17**.
5. [x] **Proof.** Component and runner tests for the scenarios above, a Maestro flow `e2e/chains.yaml` (Mode chip, a chain via accessibility actions, meter value), the iPhone perf run with a 4 card burst, the playtest, and an Impeccable critique of the feedback and Mode row (deferred, like spec 0004's, if no iOS simulator is available). Satisfies **AC-22**, **AC-23**.

## Consequences

**Positive**:
- The game gets its first real twist, with a gesture that feels arcade and stays one thumb.
- Classic stays a fixed reference: every Release 1 test and arena number keeps meaning what it meant.
- Blitz mode grows by itself: Slam-In, the clock and the bomb join when their slots flip, with no new Home control.
- Bots stay one seam: chains are just more scored candidates.

**Negative / tradeoffs**:
- Slide order decides the top card, so in a set you can't end on a card sitting in the middle of your hand.
- A meter that fills and never fires may feel empty until #9. Expect playtest comments.
- A third chip row costs vertical space on Home; the 375 × 667 fit must be rechecked.
- The press, slide and flick gestures share one pan; tuning `slideStart` against the flick start will take device time.
- Bot candidate lists grow in Blitz, so think time and scoring cost rise a little (capped by the existing +5 limit).

**Neutral**:
- `MatchSetup.preset` becomes `mode`, touching the runner, the route, Sentry setup and tests.
- `ENGINE_VERSION` changes, so replays recorded before this build are marked as the old version.
- DESIGN.md gains the pip strip, chain hint edge and feedback tiers.

## Follow-up

- [ ] #9 Characters & Blitz Powers: add the fire control on a full meter, real powers, and bot power use; `characterId` stops being null.
- [ ] #14 Tutorial: teach the slide, cancel and the chain hint glow.
- [ ] #13 Sound, music & haptics: add chain tier sounds and haptics.
- [ ] Revisit "last collected ends on top" after the playtest; letting a lift over a collected set card choose the top is the runner up (rationale.md).
