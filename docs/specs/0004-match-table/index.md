# 0004. Match table: a runner driven table with a presentation budget, one thumb play and starter bots

**Date**: 2026-12-02
**Status**: In Progress

## Summary

This spec designs the main game screen: your hand at the bottom, one to three opponents across the top, the piles in the middle, and a BLITZ! button under your thumb. A match runner (the code that owns the clock and talks to the engine) turns every engine event into a timed animation, tells the engine when it has landed, and drives simple starter bots until feature #6 brings real personalities. You play with a tap or an upward flick, matches start from a temporary Play button, and everything lives in memory, so it runs in Expo Go on your iPhone. When this ships, a full classic match is playable from start to rematch.

## Rationale

Reasoning, the options compared and the calls settled during design: see [rationale.md](rationale.md). Verification steps: see [verify.md](verify.md).

## Requirements

**User stories**:
- As a player, I want to play a whole match with one thumb, so that I can play anywhere, one handed.
- As a player, I want to see at a glance which cards I can play, whose turn it is, the color to match and any penalty aimed at me, so that fast play feels fair.
- As a player, I want every move to animate quickly and clearly, so that the match feels like a neon arcade game, not a form.
- As a player, I want to pause, quit or rematch at any time, so that the game respects my time.
- As the developer of #6, #7 and the twists, I want one runner seam that bots, setup and later rules plug into, so that no feature rewires the table.
- As the developer, I want any broken match to be reproducible from its seed and moves, so that bugs get fixed, not guessed at.

**Acceptance criteria**:

- **AC-1**: Start. The home screen has a temporary Play button (`testID` `play-button`) that pushes `/match?seats=4`. `/match` accepts `seats` (2, 3 or 4; anything else becomes 4) and an optional `seed` (a u32; anything invalid is ignored), parsed by `parseMatchParams` (*API surface*). With no seed, the runner draws one from `expo-crypto`. The match is created with `resolveRules('classic', { seats })`, the deal animates, and the first turn starts within 2 seconds of the tap.
- **AC-2**: Layout. The table lays out in the 390 × 844 design space (0001). You are always seat 0 at the bottom. Opponents sit across the top in the positions under *Layout zones* for 2, 3 and 4 seats. Each opponent shows a `PlayerChip` (roster name, card count, active glow) with a fan of `sm` card backs behind it, showing `min(handCount, 7)` backs. The draw pile and discard sit center, pause top left, BLITZ! bottom right above the hand. Every interactive control has a `testID` and an accessibility role.
- **AC-3**: Hand. Your hand is auto sorted for display (order under *Key invariants*) in `md` cards. Up to `hand.rowMax` cards (starting value 12) sit in one fanned row whose overlap tightens as it grows. Above that, the hand splits into two staggered rows (a third row is added only if needed to keep the strip below). Every card keeps a visible tappable strip at least `hand.minStrip` (20) design units wide. A drawn card slides into its sorted slot.
- **AC-4**: Turn feedback. When your turn opens (stage `choose`), exactly the cards in `legalPlays(view).playable` show the `playable` state and the rest show `rest`. The draw pile glows when drawing is legal, your chip lights, and a "Your turn" banner sweeps across once (and is announced to screen readers). Off turn, every card shows `rest` and the hand dims to `hand.idleOpacity`. While your own turn is waiting to settle, cards show `rest` without dimming.
- **AC-5**: Play. A tap or an upward flick on a `playable` card plays it, stamped as in AC-16. A tap on a card that is not playable sends no move and gives a short shake. A Prism or Prism +4 opens the four way color picker around the discard: four buttons (`color-a` to `color-d`), each in its color with its shape and spoken color name. Choosing one plays the card with that color. A tap outside the picker cancels, and the card returns to the hand.
- **AC-6**: Draw. A tap on the draw pile (`draw-pile`) draws. If the drawn card is playable, it lands in your hand raised in the `playable` state, and a Keep button (`keep-button`) appears beside the draw pile. Tapping the card plays it, and Keep keeps it. If the drawn card is not playable, the turn passes.
- **AC-7**: BLITZ! (`blitz-button`). When it is your turn, you hold 2 cards, and at least one is playable, the button lights. Tapping it arms the call (it stays lit, `accessibilityState.selected` true), and your next play carries `blitz: true`. Arming clears on any change to your hand size and at the end of your turn. (During a drawn decision the drawn card is already in your hand, so the 2 card check still holds.) If you drop to 1 card unarmed, the button pulses from the moment your BLITZ! window exists in your view until it closes, and a tap sends `callBlitz` at once, even while your turn is settling. The countdown ring starts only when the window's deadline is set (at settle). A missed call (yours or a bot's) shows a "Missed BLITZ!" callout, and the 2 penalty cards fly to that seat.
- **AC-8**: HUD. A ring around the discard shows the active color with its shape. Direction arrows around the table flip when a Flip is played. While a +2 or Prism +4 stack is pending, a `+N` badge sits on the discard and the target's chip pulses. Action callouts float briefly for Block, Flip, a stack, a Prism's chosen color, BLITZ!, a missed BLITZ! and a reshuffle. All callout text comes from the `names` tokens.
- **AC-9**: Presentation budget. Every event that reaches your view animates for the duration in the budget table (`src/match/budget.ts`, snappy values under *Presentation budget*). The runner sends `settle` stamped at `max(state.now, move.at + batch budget)`. A batch longer than `budget.batchCapMs` (2000) is compressed to fit. No `settle` is sent once `phase` is `over` (the winning play never waits for one). From an opponent's move to your turn opening takes about 0.6 s. Card motion runs in worklets on the UI thread, and React state never drives a frame.
- **AC-10**: Early tap. While `view.current` is 0 and the stage is `awaitingSettle` (the engine reports nothing playable then), every tap on a card or the draw pile is held without a hint check (a newer tap replaces it). This includes the settle after your own draw. At `settle`, the runner checks the held tap against the fresh `legalPlays` (for a drawn decision, those hints). If it is legal, it is applied at the settle's `at` (a held Prism opens the picker instead). If not, it is dropped with a shake. A Keep tap during the wait is dropped with a shake. Only one tap is ever held.
- **AC-11**: Starter bots. Opponent seats are driven by the pure `starterPolicy` in `src/bots/starter.ts`, typed as the engine's `Policy` (`(view, rng) => MoveIntent | null`). It returns null unless `view.current` is its seat and the stage is `choose` or `drawnDecision`. In `choose` it plays a seeded random playable card (answering a penalty stack when it can, since `legalPlays` then lists only answers), and draws only when nothing is playable. In `drawnDecision` it always plays the drawn card. For a Prism it picks the color it holds most (ties go to the first in `COLORS` order). On a play from a 2 card hand it sets `blitz: nextFloat(rng) >= 0.2`, so 20% of those plays miss and take the penalty. It never sends `callBlitz`. RNG draws happen in a fixed order: card pick, then color, then the BLITZ! roll. After every settle that hands the bot a decision (its turn start and its drawn decision), the runner waits `starterThinkMs(rng)` (500 to 1200 ms), drawn from the same stream after the policy's draws. Each bot uses its own stream from `deriveSeed(seed, seat)`. With the same seed and the same human moves, bots make the same moves at the same `at`.
- **AC-12**: Pause. The pause button (`pause-button`), the Android back button, and the app leaving `active` (including iOS `inactive`) all open the pause overlay. The iOS swipe back gesture is off on `/match`. While paused, active time freezes: no deadline, bot move, animation budget or result delay advances, and taps are ignored. Pause is a no op while `over` or `error`, and repeated pause triggers (such as `inactive` then `background`) are idempotent. The overlay stays until you tap Resume (`resume-button`). Restart (`restart-button`) and Quit (`quit-button`) each ask once to confirm. Restart deals a new match with the same seats and a new seed. Quit returns home. The screen is kept awake only while a match is playing.
- **AC-13**: Result. When the match ends, a win plays a particle burst from the discard and a large "YOU WIN". A loss dims the table and glows the winner's chip. About 1.5 s later, the result panel (`result-panel`) rises over the table. It shows every seat's place (shared places as 1, 2, 2, 4), name and cards left; your cards played, penalties passed on and BLITZ! misses; and the match time (`m:ss` of active time) and turn count. If the `matchOver` reason is `matchCap` or `turnCap`, the heading says "Time's up". Rematch (`rematch-button`) deals in place with the same seats and a new seed. Home (`home-button`) returns home.
- **AC-14**: Errors. If `apply` rejects a bot move or a runner move (`settle`, `tick`), or the runner throws, the match freezes and an error panel (`error-panel`, "Something glitched") offers New match and Home. Sentry receives the error with the seed, setup, `ENGINE_VERSION` and the full move list as an attachment. A render crash on `/match` shows the same panel through the route's error boundary. A human move the engine unexpectedly rejects only shakes the card and leaves a Sentry breadcrumb.
- **AC-15**: Fairness. The match store and `render/` receive only `view(state, 0)`, `legalPlays` of that view, and events filtered for seat 0 as `FilteredEvent` (exported by `src/match/`): the same shapes as `EngineEvent`, except another seat's `cardDrawn` has `card: null`. The one exception is the dev peek: in non production variants, a toggle in the pause overlay shows the bots' hands face up. In the production variant the toggle is not rendered and the runner's peek returns null.
- **AC-16**: Tap time. Card, draw, Keep, color and BLITZ! taps are stamped on the JS thread with `deps.clock()` the moment the gesture callback reaches JS, then converted to active match time (Release 1 only; UI thread stamping moves to #10 Slam-In). Each deadline's `tick` runs `inputGraceMs` (80) of wall time after the deadline, so a tap stamped before the deadline that reaches JS within the grace is applied before the tick. A tap that reaches JS after its deadline's tick has run is dropped silently, with the lag in a Sentry breadcrumb.
- **AC-17**: Smoothness and motion settings. On the iPhone 11 in `pnpm start:go:perf`, a full 4 seat match shows under 1% janky frames on `JankMonitor` (read from the dev readout in the pause overlay). The 0003 tier rules apply. With Reduce Motion on, the banner, callouts, arrows and burst go through `useMotion()` and `useEffects()`: short fades, no particles, no shake.
- **AC-18**: Accessibility. Cards follow the 0003 contract (role, spoken label, `card-<id>`). Each opponent chip reads its name, card count and turn. Picker buttons read their color name. The penalty badge reads its amount and target, for example "plus 4 aimed at Nova". The result panel reads place by place. Text uses `GameText` and stays within the 1.3× cap.

## Decision

**Chosen option**: Option 1: a runner driven table. An imperative runner owns the engine state, the active clock and all scheduling. It publishes your seat's view to a small Zustand store and pushes filtered event batches to a `render/` timeline that animates them on the UI thread, sending `settle` when each batch's budget elapses.

The runner lives in `src/match/`, the starter bot in `src/bots/`, the table views and timeline in `src/render/table/`, the overlays and HUD in `src/ui/match/`, and the route stays thin in `src/app/match.tsx`.

**Implementation skills**:
- `expo-router` (`expo/skills`, `.agents/skills/expo-router/`): the `/match` route, its params, disabling swipe back, the route error boundary.
- `expo-animation` (`expo/skills`, `.agents/skills/expo-animation/`): card flights, flick handoff, press feedback.
- `reanimated-skia-performance` (`andreev-danila/skills`, `.agents/skills/reanimated-skia-performance/`): the timeline's shared values, jank diagnosis. Use only what fits Reanimated 4.7 / worklets 0.13 / Skia 2.14.
- `react-native-skia` (`tristanmanchester/agent-skills`, `.agents/skills/react-native-skia/`): the win burst on `ParticleLayer`.
- `game-ui-ux` (`gamedev-skills/awesome-gamedev-agent-skills`, `.agents/skills/game-ui-ux/`): HUD anchoring, safe areas, event driven HUD.
- `impeccable` (`pbakaus/impeccable`, `.agents/skills/impeccable/`): critique of the table screenshots (build task 6).
- To install at build task 1, **by you after reading it**: `zustand-state-management` (`jezweb/claude-skills`): store shape and selectors.

## Feature design

All sizes are in design units (0001's 390 × 844 space).

### Data model sketch (confirmed)

Everything is in memory. Engine state stays exactly as 0002 defines it; nothing new goes into it.

| Entity (where) | Fields | Notes |
|---|---|---|
| `MatchSetup` (route params → runner) | `seats: 2\|3\|4` (req), `preset: 'classic'` (fixed in Release 1), `seed?: u32` | Built by the route from params; #7 passes its own later |
| `MatchSession` (inside the runner, one per match screen) | `generation: number`, `setup`, `seed: u32`, `state: MatchState`, `moves: Move[]`, `clock: { originMs, pausedAtMs: number \| null, pausedTotalMs }`, `heldTap: { kind: 'card' \| 'draw', cardId: CardId \| null } \| null`, `botRng: RngState[]` (index = seat; seat 0 unused), `timers: { deadline, settle, bot, result }`, each stored as `{ targetActiveMs, handle } \| null` | The only holder of full state. Disposed on quit, unmount or rematch. Every timer stores its target in active time, never wall time |
| `MatchStore` (Zustand, `src/stores/matchStore.ts`) | `status: 'dealing' \| 'playing' \| 'paused' \| 'over' \| 'error'`, `view: PlayerView \| null`, `hints: LegalPlays \| null`, `seatNames: string[]`, `overlay: 'none' \| 'colorPicker' \| 'pause' \| 'result' \| 'error'`, `pendingPrism: CardId \| null`, `blitzArmed: boolean`, `banner: { kind: 'yourTurn', key: number } \| null`, `result: ResultSummary \| null`, `peek: CardId[][] \| null` (dev only) | Updated at move speed, never per frame. One instance, reset by the runner on each new match |
| `ResultSummary` (in the store) | `rows: { seat, name, place, cardsLeft }[]`, `you: { cardsPlayed, stacksPassed, blitzMisses }`, `matchTimeMs`, `turnCount`, `reason: 'out' \| 'matchCap' \| 'turnCap'`, `youWon: boolean` | `rows` from the engine's `Placing` list, `reason` copied from the `matchOver` event, the rest from the final state |
| `PresentationBudget` (static, `src/match/budget.ts`) | event type → ms; `batchCapMs` 2000 | Values under *Presentation budget* |
| `EventBatch` (runner → timeline) | `{ id, generation, startAt, events: FilteredEvent[], durations: number[], view: PlayerView }` | A subscription, never React state. `view` is the view after the batch, so the timeline reconciles to it at batch end |
| `BotRoster` (static, `src/match/roster.ts`) | `names: ['You', 'Volt', 'Nova', 'Pixel']` (index = seat) | #6 and #9 replace it. Names are original |

Relationships: one `/match` screen has one runner, which owns one session, writes the one store and feeds one timeline. `ResultSummary` is derived once from `matchOver`. Hand order and card positions are derived in `render/` and never stored.

### State transitions

- `MatchStore.status`: `dealing` (after `createMatch`, until the deal settles) → `playing` → `over`. From `dealing` or `playing`: → `paused` → back to the status it left. Any status → `error` (terminal for that match; New match starts a fresh session).
- `overlay`: `none` ↔ `colorPicker` (Prism tapped; cancelled or color chosen). `none` / `colorPicker` → `pause` → previous overlay on Resume. `none` → `result` (1.5 s after `matchOver`). Any → `error`.
- Held tap: `empty → held` (tap while your turn awaits settle) → `applied | dropped` (at settle).
- BLITZ! button: `off → lit` (your turn, 2 cards, one playable) → `armed` (tap) → `off` (any play). `off → pulsing` (your window opened) → `off` (called, missed or cancelled).

### Layout zones (design units, starting values, tuned in the gallery)

| Zone | Placement |
|---|---|
| Top bar | y 0 to 56 inside the safe area. Pause icon button top left |
| Opponents | y 72 to 230. 2 seats: one at top center. 3 seats: top left and top right. 4 seats: left, center (raised) and right on an arc. Chip below its fan |
| Center | y 280 to 500. Draw pile left of center, discard right of center, active color ring around the discard, direction arrows on an ellipse around both, color picker fanning around the discard |
| Banner and callouts | over the center zone |
| Action row | y 520 to 600. Your own `PlayerChip` bottom left. Keep button beside the draw pile when shown. BLITZ! button bottom right, inside the right thumb arc |
| Hand | from y 620 to the bottom safe area. `md` cards, centered |

Layout constants live in `src/render/table/layout.ts`. New tokens in `src/ui/theme/tokens.ts` (moved together with `docs/DESIGN.md`): `hand.rowMax` 12, `hand.minStrip` 20, `hand.rowGap` 40, `hand.idleOpacity` 0.85, `opponent.maxBacks` 7, and the callout names under `names.callout` (Block!, Flip!, the stack text "+N", "Magenta!" style color calls, BLITZ!, Missed BLITZ!, Reshuffle).

### Presentation budget (snappy, starting values)

| Event | ms | Event | ms |
|---|---|---|---|
| `dealt` | 1200 (whole deal, staggered) | `startCardFlipped` | 300 |
| `cardsPlayed` | 360 (240 flight + 120 land) | `colorChosen` | 200 |
| `turnSkipped` | 300 | `directionReversed` | 300 |
| `penaltyStacked` | 200 | `penaltyTaken` | 120 × cards drawn (its `cardDrawn` events with reason `penalty` fly in that time and cost 0) |
| `cardDrawn` (reason `draw` or `blitzPenalty`) | 240 for the first, 120 for each more | `drawSkipped` | 200 |
| `pileReshuffled` | 500 | `blitzCalled` | 400 |
| `turnStarted` | 240 | `matchOver` | 1500 |
| all other events | 0 | | |

Batches come from settle waiting moves and from `createMatch` (the deal batch, whose first `settle` is stamped at `0 + budget`). Events produced by a `tick` (BLITZ! penalty draws) animate at once in parallel and never wait for `settle`. Deal flights take your card ids from the batch's `view` (the `dealt` event carries only counts). Compression: when a batch sums over `batchCapMs`, every duration is scaled by `batchCapMs / total`. Opponent plays to your turn: 360 + 240 = 600 ms.

### API surface

The runner is a plain TypeScript object with dependencies injected, so Jest drives it with fake timers.

| Function | Key inputs | Key outputs | Access | Key errors / behavior |
|---|---|---|---|---|
| `parseMatchParams(params)` (`src/match/params.ts`) | raw `useLocalSearchParams()` values (`string \| string[] \| undefined`) | `{ seats, seed? }` | the route | takes the first element; `seats` must be exactly `'2'`, `'3'` or `'4'`, else 4; `seed` must match `/^\d+$/` and be at most 2^32 − 1, else dropped |
| `createMatchRunner(setup, deps)` (`src/match/runner.ts`) | `MatchSetup`; `deps: { clock(): number, setTimer, clearTimer, randomSeed(): u32, store, report }` | `MatchRunner` | `src/match/useMatchRunner.ts` only, created inside a `useEffect` (never during render) and disposed in its cleanup | Throws only on a programmer error (bad setup) |
| `runner.start()` | none | deals, `status: 'dealing'` | screen | none |
| `runner.tapCard(cardId, stampMs)` | card id, JS stamp | play, held tap, opens picker, or shake | `render/table` | your turn settling → held (AC-10); otherwise not playable → shake signal, no move |
| `runner.chooseColor(color, stampMs)` / `runner.cancelColor()` | color key | play with color / picker closed | `ui/match` | none |
| `runner.tapDraw(stampMs)` / `runner.keep(stampMs)` | JS stamp | `draw` / `keep` move | `render/table`, `ui/match` | draw while your turn settles → held; keep while settling → shake; otherwise ignored when not legal |
| `runner.tapBlitz(stampMs)` | JS stamp | arms, or sends `callBlitz` at once (allowed while settling) | `ui/match` | ignored when neither applies |
| `runner.pause(reason)` / `runner.resume()` | `'button' \| 'back' \| 'appState'` | clock frozen / running; timers re-armed at `targetActiveMs − activeNow` | screen | idempotent; no op while `over` or `error` |
| `runner.restart()` / `runner.dispose()` | none | new session with a new seed (any route `seed` is ignored) / all four timers cleared | screen | bumps `generation` first, then resets the store |
| `runner.subscribe(listener)` | `(batch: EventBatch) => void` | unsubscribe function | `render/table/timeline` | none |
| `runner.onShake(listener)` | `(cardId \| 'draw') => void` | unsubscribe | `render/table` | none |
| `runner.peek()` | none | `CardId[][] \| null` | pause overlay, dev only | null in production |
| `useMatchStore(selector)` (`src/stores/matchStore.ts`) | selector | slice | `render/`, `ui/` | none |
| Route `/match` (`src/app/match.tsx`) | `seats?`, `seed?` | the screen | everyone | invalid params fall back (AC-1) |

**The pump.** Every move the runner sends (human, bot, `settle`) goes through one `pump(move)` function: (1) while `nextDeadline(state)` is at or before `move.at`, apply a `tick` at that deadline (looping, since several BLITZ! windows and the match cap can be due at once); (2) apply the move; (3) publish; (4) re-arm the deadline timer for the new `nextDeadline`. The deadline timer itself calls the same loop with no move. It fires `inputGraceMs` (80) of wall time after the deadline, so a tap stamped before the deadline that reaches JS within the grace is applied first. There is no tap queue: taps apply on arrival, and the grace only delays the tick (so BLITZ! penalties land 80 ms late, which is invisible).

**Publish.** After every successful `apply` (including `tick` and `settle`), the runner writes `view(state, 0)` and `legalPlays` of it to the store, and emits the move's filtered events as an `EventBatch`. The store is truth for controls and HUD. The timeline holds back only card motion inside `render/`, and snaps cards to the batch's `view` when the batch ends, so a dropped batch never strands a card.

**Generation guard.** Every public runner method, timer callback and timeline listener checks the session's `generation` and does nothing if it changed (after quit, rematch or dispose).

### Value sourcing

| Action | Value produced / displayed | Source |
|---|---|---|
| start | seats | route param `seats`, via `parseMatchParams` (AC-1) |
| start | seed | route param `seed` via `parseMatchParams`, else `expo-crypto` `getRandomValues(new Uint32Array(1))[0]`; restart and rematch always use a new one |
| deal | first `settle` `at` | `0 + deal batch budget` (`createMatch` events) |
| start | ruleset | `resolveRules('classic', { seats })` |
| start | seat names | `BotRoster.names` |
| any human move | `at` | `deps.clock()` when the gesture callback reaches JS, then `stamp − clock.originMs − pausedTotalMs`, raised to at least `state.now`; taps arriving while paused are ignored |
| held tap | `at` | the `settle` move's `at` |
| bot move | which move | `starterPolicy(view(state, seat), botRng[seat])` |
| bot move | `at` | the `at` of the settle that handed the bot its decision (turn start or drawn decision) + `starterThinkMs(botRng[seat])` (500 to 1200), drawn after the policy's draws |
| bot BLITZ! | armed or missed | inside `starterPolicy`: on a play from a 2 card hand, `blitz = nextFloat(rng) >= 0.2` |
| bot Prism | color | most held color in the bot's remaining hand, ties by `COLORS` order, none colored → `randInt(botRng[seat], 4)` |
| `settle` | `at` | `max(state.now, move.at + batch budget (compressed))`; none when `phase` is `over` |
| result panel | when shown | `matchOver` event `at` + 1500 (its budget), as the `result` timer in active time |
| `tick` | `at` | `nextDeadline(state)` |
| active time | now | `deps.clock()` (JS `performance.now()`) minus `originMs` minus `pausedTotalMs` |
| hand cards, order | ids, display order | `view.hand`, sorted by color in `COLORS` order (numbers ascending, then `skip`, `reverse`, `draw2`), then `wild`, `wild4` (classic has no Bomb) |
| face names on cards, callouts | display text | the `names` tokens in `src/ui/theme/tokens.ts` (`skip` → Block, `reverse` → Flip, `draw2` → +2, `wild` → Prism, `wild4` → Prism +4), via `src/render/cards/labels.ts` |
| hand card state | playable or rest | `hints.playable` while `view.turn.stage` is `choose` or `drawnDecision` and `view.current` is 0, else `rest` |
| hand dimmed | yes or no | `view.current !== 0` (not dimmed while your own turn settles) |
| draw pile glow | on or off | `hints.canDraw` |
| Keep button | shown | `hints.canKeep` |
| BLITZ! button lit | yes or no | your turn, `view.hand.length === 2`, `hints.playable.length > 0` |
| BLITZ! button pulsing | yes or no | `view.blitzDeadlines` has an entry for seat 0 (pulse at once; the countdown ring waits until its `deadline` is non null) |
| `blitz` flag on a play | true or false | `store.blitzArmed`, cleared when `view.hand.length` changes or `view.current` leaves 0 |
| opponent chip | name, count, active | `seatNames[i]`, `view.seats[i].handCount`, `view.current === i` |
| opponent fan | backs shown | `min(view.seats[i].handCount, opponent.maxBacks)` |
| discard top, Prism color | card, chosen color | `view.topCard`; `chosenColor` = `view.activeColor` when the top is a Prism |
| color ring | color, shape | `view.activeColor` → `color.card`, `symbol` |
| direction arrows | direction | `view.direction` |
| penalty badge | amount, target | `view.penalty.amount`, `seatNames[view.current]` |
| turn banner | shown | a `turnStarted` event for seat 0, at its settle |
| callouts | text | event type → `names.callout` |
| result rows | place, cards left | `matchOver.result` |
| result name | name | `seatNames[seat]` |
| your stats | cards played, penalties passed, misses | `matchOver` stats for seat 0: `cardsPlayed`, `stacksPassed`, `blitzMisses` |
| match time, turns | `m:ss`, count | final `state.now`, `state.turnCount` (read in the runner, copied into `ResultSummary`) |
| result reason | `out`, `matchCap` or `turnCap` | the `matchOver` event's `reason` |
| dev peek | bot hands | `state.seats[i].hand`, only when `appVariant !== 'production'` |
| `appVariant` | variant | `Constants.expoConfig.extra.appVariant` (set in `app.config.ts`, as the 0003 gallery reads it) |
| error report | seed, setup, moves, version | `MatchSession` and `ENGINE_VERSION` |
| keep awake | on or off | `status === 'playing'` or `'dealing'` |
| jank readout | percent | `JankMonitor` (0003), dev only |

### Key invariants

- **Truth lives only in the runner.** `render/` and `ui/` read the store and the event feed, and send intents through the runner (0001 rule 2). Nothing outside `src/match/` reads `MatchState`.
- **The human seat is 0.** Only seat 0's `view` reaches the store.
- **One clock.** Every `at` is active match time from `deps.clock()`. Paused time never counts. No `Date.now()` anywhere in the runner.
- **JS stamps in Release 1.** Taps are stamped when they reach JS. Only BLITZ! is timed (a 2 s window), so a few ms of lag is harmless. #10 Slam-In owns moving stamps to the UI thread.
- **Settle discipline.** Exactly one `settle` follows each settle waiting move while `phase` is `playing`, stamped `max(state.now, move.at + budget)`. Every move goes through the pump. The runner never waits on an animation callback.
- **Generation guard.** Nothing from a disposed or replaced session (timer, listener, tap) changes the store or sends a move.
- **Bots act only on their turn**, after their seat's turn settles, with a move from `starterPolicy`. A bot move that is rejected is a bug (AC-14), never retried.
- **One held tap at most.** It is applied or dropped at the next settle and never survives a turn change.
- **Starter bots are pure.** `src/bots/starter.ts` imports only `src/engine/` (0001 rule 1) and matches the engine's `Policy` type, so `simulate` runs it.
- **Dev peek is stripped in production**: the toggle is not rendered and `peek()` returns null when `appVariant === 'production'`.
- **Callout and banner text comes from `names`**, so the 0003 banned names test covers the table.
- **Every animation goes through `useMotion()`**, and effects through `useEffects()` (0003).

### Security model

No accounts, network or regulated data. The concern is fairness. Bots see only `view(state, seat)` for their own seat. The UI sees only seat 0's view and filtered events. The dev peek breaks this on purpose, and only in development and preview variants. Sentry reports carry the seed and moves (game data, no personal data). Consent gating for Sentry stays with #17.

### Configuration required

No environment variables or secrets. New dependencies via `npx expo install`: `zustand`, `expo-crypto`, `expo-keep-awake`. Confirm at install that each resolves for SDK 58 and runs in Expo Go. Persistence (MMKV) is not added here (see Follow-up).

### Critical test scenarios

- Happy path (Jest, fake timers): a runner with 3 starter bots plays a seeded 4 seat match while a scripted human plays the first playable card each turn. It reaches `over`, the store holds a `ResultSummary`, and every `settle` matches the budget. Verifies **AC-1**, **AC-9**, **AC-11**, **AC-13**.
- Bots alone: `simulate` with `starterPolicy` on every seat over 500 seeds. All matches finish, no move is rejected, and the replay is deterministic. Verifies **AC-11**.
- Held tap: a tap during your turn's `awaitingSettle` is applied at settle when still legal, and dropped with a shake when not. Verifies **AC-10**.
- Grace: a BLITZ! tap stamped 1990 ms into the window reaches the runner 50 ms after the deadline (inside the 80 ms grace). It is applied before the `tick` and counts as called. A second tap arriving after the tick ran is dropped with a breadcrumb, not an error. Verifies **AC-7**, **AC-16**.
- Pump: two BLITZ! deadlines and a bot move due in the same pump apply as tick, tick, move, with no `DEADLINE_PENDING`. Verifies **AC-9**, **AC-16**.
- Winning play: the last card ends the match, no `settle` is sent, no error appears, and the result shows after 1500 ms. Verifies **AC-9**, **AC-13**.
- Pause: pausing for 10 s in the middle of a BLITZ! window leaves the deadline unchanged in active time, no bot moves during the pause, taps are ignored, and the timers re-arm on resume. Pausing after `over` does nothing. Verifies **AC-12**.
- Rematch race: a timer from the old session firing after `restart()` changes nothing. Verifies **AC-12**, **AC-13**.
- Failure: a bot policy stubbed to return an illegal move freezes the match, sets `status: 'error'`, and calls `report` once with the seed and moves. Verifies **AC-14**.
- Fairness: across a full match, every store `view` and every batch contains no card id from another seat's hand, except through `peek()` in development. Verifies **AC-15**.
- Components: hand sorting and the two row split at `rowMax + 1`; card states from hints; picker buttons; BLITZ! lit, armed and pulsing; result panel rows. Verifies **AC-3**, **AC-4**, **AC-5**, **AC-7**, **AC-13**, **AC-18**.
- Device (manual, `verify.md`): a full 4 seat match by thumb on the iPhone 11, plus 2 and 3 seat layouts, pause by app switch, rematch, and the jank readout. Verifies **AC-2**, **AC-5**, **AC-6**, **AC-8**, **AC-12**, **AC-17**.

## Build plan

Skateboard: first a headless runner that plays real matches in Jest, then the thinnest playable table on your iPhone, then grow its interaction, feel and polish. Every step leaves a playable build.

1. **Foundations.** Install `zustand`, `expo-crypto` and `expo-keep-awake` with `npx expo install`. **Human step:** you read, then install, `jezweb/claude-skills@zustand-state-management`. Write `starterPolicy` and `starterThinkMs` with the 500 seed `simulate` test. Satisfies **AC-11**.
2. **Headless runner.** `budget.ts`, `roster.ts`, `params.ts`, `matchStore.ts`, the `FilteredEvent` type, and `createMatchRunner` with the active clock, the pump, publish, settle scheduling and compression, the deadline timer with input grace, bot scheduling, held tap, the generation guard, pause and resume re-arming, `ResultSummary` and the result timer, the error path with Sentry reporting, and `peek`. Jest with fake timers covers the scenarios above. Satisfies **AC-9**, **AC-10**, **AC-11**, **AC-14**, **AC-15**, **AC-16**.
3. **Skateboard table on your iPhone.** `/match` route with params and swipe back off, the temp Play button, the 4 seat layout, a sorted one row hand, tap to play, tap to draw, the timeline animating flights for plays and draws, and a plain result panel with Rematch and Home. A full match is playable by thumb. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-5**, **AC-6**, **AC-13**.
4. **Full interaction.** Flick to play, the Prism color picker, the Keep flow, BLITZ! armed and late, the held tap with shake, the two row hand, 2 and 3 seat layouts, hand states and dimming, and the turn banner. Satisfies **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-7**, **AC-10**.
5. **HUD, feel and safety.** Color ring, direction arrows, penalty badge, callouts and their tokens, opponent fans, the win burst and loss dim, the full result panel with stats, the pause overlay (button, back, AppState, confirmations), keep awake, the error panel and route error boundary, the dev peek and jank readout. Satisfies **AC-2**, **AC-8**, **AC-12**, **AC-13**, **AC-14**, **AC-15**, **AC-17**, **AC-18**.
6. **Proof.** Component tests, a Maestro flow `e2e/match.yaml` (seeded match through to rematch, written now, run once #20 has a dev build), the iPhone checklist and perf run recorded in `verify.md`, and an Impeccable `critique` of table screenshots with P0 and P1 findings fixed or waived. Satisfies **AC-17**, **AC-18**.

## Consequences

**Positive**:
- Release 1 becomes playable end to end on your iPhone in Expo Go, before bots, setup or persistence exist.
- One runner seam: #6 swaps the policy and think time, #7 passes setup params, and the twists add events to the budget table, without rewiring the table.
- Every match replays from seed plus moves, and errors arrive in Sentry with both.
- The UI never holds full state, so fairness carries over to online play later.

**Negative / tradeoffs**:
- A killed app loses the match. The 0001 snapshot (rule 7) is deferred until a dev build exists.
- The held tap can surprise a player when the board changes under it. The shake explains it, but expect tuning.
- The fanned hand at `rowMax` gives each card a strip of about 25 units, under the 44 unit button minimum. The full card height and the two row split make up for it. Tune it on device.
- A "Your turn" banner on every turn can feel repetitive in long matches. It's tokenized and easy to drop.
- Card hit strips overlap. Native z order picks the top card, so a tap near an edge can hit the neighbor.
- The runner carries the hardest logic in the app (clock, grace, held tap, settle). A runner bug looks like a rules bug, which is why build task 2 is headless and test heavy first.
- Maestro flows can't run on this machine or for free yet, so device checks stay manual until #20.

**Neutral**:
- The starter bot and roster names are placeholders that #6 and #9 replace.
- The temp Play button is replaced by #7.
- No sound or haptics here. #13 hooks into the same events.

## Follow-up

- [ ] **Persistence (resume after app kill)**: add the MMKV snapshot from 0001 rule 7 once a dev build can run on a device (#20). Until then, matches are in memory only. Enroll as its own scope item when #20 lands.
- [ ] **#6 Bot opponents**: replace `starterPolicy`, `starterThinkMs` and the 20% BLITZ! miss with personality policies through the same runner seam.
- [ ] **#7 Home & match setup**: replace the temp Play button and pass `seats` (and difficulty) to `/match`.
- [ ] **#10 Slam-In**: move tap stamps to the UI thread (Gesture Handler 3.3 sends no native timestamp). Prove on device that a worklet's `performance.now()` shares the JS clock, then convert in the runner. Release 1 stamps on JS (2026-12-02 cross check).
- [ ] **#11 Shot Clock**: decide whether a long JS stall should cap active time advance (0001's frame step cap). Release 1 relies on JS stamps plus the input grace.
- [ ] **#13 Sound, music & haptics**: subscribe to the same event batches.
- [ ] **AGENTS.md (`/sync`)**: add `zustand-state-management` to `## Agent skills` (project wide state convention, root). Add the rule "the human seat is 0 and only its view leaves `src/match/`".
- [ ] **Scope**: carry the Maestro run of `e2e/match.yaml` into #20 with the other deferred device checks.
