# 0010. Shot Clock: a draining ring on whoever's turn it is, urgent in the last 3 seconds, fair at zero

**Date**: 2026-12-04
**Status**: In Progress

## Summary

This spec builds the Shot Clock, the twist spec 0002 already wrote the rule for (AC-21): 6 seconds per turn, a draw and a lost turn when it runs out, and 3 seconds to decide on a playable drawn card. A ring drains around the chip of whoever's turn it is, and on your turn a thin bar drains along the top of your hand too; in the last 3 seconds both turn the warn color, pulse, and big 3, 2, 1 digits show by your hand. A timeout shows "Time's up!" (or "Kept" for a drawn card) and closes anything you had open. To stay fair, a late firing timer waits one extra step so in time taps usually land first, screen reader users get a longer clock (15 s), and bots never run out of time.

## Requirements

**User stories**:
- As a player, I want to see whose time is running and how much is left at a glance, so that the clock adds pressure without surprises.
- As a player, I want an unmistakable warning before my time runs out, so that a timeout never feels like a bug.
- As a player, I want a tap I made in time to count even if my phone hiccups, so that the clock is fair on any device.
- As a screen reader user, I want enough time to hear my hand and act, so that the twist is playable for me.
- As a player, I want bots to play inside the clock like I must, so that the balance I know does not change.

**Acceptance criteria**:

*Engine*
- **AC-1**: Slot built. `src/engine/rules/clock.ts` implements spec 0002 AC-21 exactly. At `settle`, with `shotClock` on, it sets `turn.deadline` to `at + turnMs` when the stage becomes `choose`, or `at + drawDecisionMs` when it becomes `drawnDecision`; with the clock off `turn.deadline` stays null. Tick step 4 (after slam close, BLITZ! windows and the bomb, before the match cap) runs when `turn.deadline === at`. From `choose`: emit `timeout { seat, stage: 'choose' }`, add 1 to `stats.timeouts`, then take the pending penalty if one is aimed at the seat (a normal take, so a shielded seat bounces it per spec 0008 AC-6), else draw 1 with reason `timeout` (reshuffling as a normal draw does). From `drawnDecision`: emit `timeout { seat, stage: 'drawnDecision' }` and keep the card exactly as `keep` does (no stat). Either way the turn ends and moves to the next seat's `awaitingSettle`; a lit bomb stays with its holder. `createMatch` throws (setup error) when `turnMs` or `drawDecisionMs` is not greater than `slamWindowMs`, so a held move always resolves before a turn deadline. The slot sets `built: true`, so Blitz gains the clock on its own (spec 0007 AC-3) and Classic is unchanged. `ENGINE_VERSION` goes up by one; the golden Classic replay from spec 0007 AC-1 replays identically.
- **AC-2**: Rule tests. Scenario tests cover: a `choose` timeout drawing 1 and counting in `stats.timeouts`; a timeout under a pending stack taking it (`penaltyTaken`); a shielded seat timing out under a stack bouncing it; a `drawnDecision` timeout keeping the card with no stat; the deadline at `settle + turnMs` and `settle + drawDecisionMs`; a `firePower` clearing the deadline and the next `settle` restarting it in full; the `settle` after a winning slam starting the slammer's clock; a move at exactly the deadline rejected with `DEADLINE_PENDING`; a BLITZ! window and a timeout due at the same `at` (the BLITZ! penalty first, then the timeout); a slam window close and a turn deadline due at the same `at` (the close resolves first; if a slam won or a held move applied, the old turn deadline is gone and no timeout fires; the winner's clock starts at its own `settle`); `firePower` (legal only in `choose`, spec 0008 AC-2) returning to `choose` with a full fresh deadline at the next `settle`; a frozen next seat skipped after a timeout; the clock off leaving `turn.deadline` null in every state; and the `createMatch` setup error. Each rejected move leaves state unchanged and draws no RNG.
- **AC-3**: Simulation. `simulate`'s random legal policy draws an idle roll as the first draw of its own turn branch (after the slam and BLITZ! draws, before the turn decision), only when all hold: `shotClock` on, `v.current === v.seat`, stage `choose` or `drawnDecision`, and `heldMove === null`. When `nextFloat < 0.1` it returns null. With the clock off nothing is drawn, so Classic seeds are unchanged. The instant runner, when the current seat returns null and `turn.deadline` is set, sends a `tick` at `nextDeadline(state)` (whichever deadline that is) and continues its loop; with no turn deadline set it throws as today. 1000 seeded matches at 2, 3 and 4 seats with every built twist on reach `phase: 'over'` with no rejected move, card conservation after every move, at least one timeout of each stage across the run, and `stats.timeouts` equal to the count of `choose` timeout events, inside the existing 10 second Jest budget (measure it in build step 1; if it does not fit, cut the count per seat size and note it here, as spec 0009 did).

*Bots*
- **AC-4**: Bots never time out. A pure test asserts that every bot's longest possible decision delay (each personality's `thinkMs` maximum plus `THINK.perExtraCandidateMs × THINK.maxExtraCandidates`, today 2100 ms) is below the default `drawDecisionMs` (3000). The spec 0007, 0008 and 0009 arena suites add `shotClock: true` to their pinned twists and pass their bands with no dial change, and every arena match ends with zero `timeout` events. The runner parity test (spec 0009 AC-10) runs one 4 seat Blitz match with the clock on through both and compares the moves.

*Runner and fairness*
- **AC-5**: Late timer yield (best effort). Today `pump` already applies a late tap before the tick when the tap reaches JS first (`catchUp` runs only up to the tap's `at`); the gap is a deadline timer callback that runs before the tap's task. The deadline timer keeps its `INPUT_GRACE_MS` (80) grace. When the runner arms it, it stores `wallTarget` (the wall time the handle should fire: arm time plus delay, grace included), recomputed whenever it is armed again (including after resume). When it fires, `lateMs = deps.clock() − wallTarget`. If `lateMs > INPUT_GRACE_MS` (a stall), the runner yields once (`setTimer(fn, 0)`) before running due ticks, giving queued taps a chance to apply first. JS gives no ordering guarantee between that timer and queued `scheduleOnRN` work, and a tap still in the touch pipeline is not helped, so this narrows the gap and never closes it; the AC-15 breadcrumb measures it. It yields at most once per deadline, does nothing while paused, and applies to every deadline the timer runs. A tap that arrives after the timeout ran (your turn is over) is dropped silently, with no shake, and counted as `lateTaps` on that timeout's breadcrumb. A fake timer test covers the branch: a 300 ms late fire yields once, and a tap stamped 30 ms before the deadline delivered in that yield applies while the timeout does not.
- **AC-6**: Your timeout on the table. A `tick` whose batch holds a `timeout` publishes, and the runner schedules the `settle` with that batch's budget (the existing after tick path). The budget table adds `timeout: 400`; the draw or the taken stack then uses the existing draw and penalty budgets. On a `timeout` for seat 0, the runner closes the color picker in the same publish (`overlay: 'none'`, `pendingPrism: null`). Aim mode already ends with nothing sent when the stage leaves `choose` (spec 0008 AC-12), which a timeout does. The hand cancels any slide or flick in progress (snaps back, sends nothing) when `view.current` stops being 0. The armed BLITZ! clears as it does at any end of your turn. No timeout can happen while paused (the deadline timer has no handle then).
- **AC-7**: Screen reader clock. `src/services/screenReader.ts` keeps a cached boolean from `AccessibilityInfo.isScreenReaderEnabled()` at app start and the `screenReaderChanged` listener. The runner's deps gain `screenReaderOn(): boolean`, read at each session start (first match, restart, rematch). In Blitz, when it returns true, the runner adds `turnMs: RELAXED_TURN_MS` (15000) and `drawDecisionMs: RELAXED_DRAW_MS` (8000) to the overrides of the `resolveRules` call that builds the session's ruleset (`runner.ts` session start, beside `twists: builtTwists()`), so the ruleset in the state carries them and a replay reproduces them. Bots are unaffected in practice (AC-4). A change during a match alters nothing in that match (clock lengths and the fixed 3 s urgency mark alike); the next session reads it again. Classic is unchanged.
- **AC-8**: Pause. Pausing in the middle of a turn freezes the clock in active time: the deadline is unchanged, the ring and bar stop where they are, no timeout fires during the pause however long it lasts, and on resume the same time is left. A runner test pauses for 10 s at 2 s left and checks the timeout lands exactly 2 s of active time after resume; a second test pauses through the app state path (`AppState` leaving `active`, as `useMatchLifecycle` does) rather than calling `pause()` directly.

*On the table*
- **AC-9**: Chip ring. Whenever `view.turn.deadline` is non null, the active seat's `PlayerChip` (rivals across the top, and your own chip bottom left) shows a ring (testID `clock-ring-<seat>`) draining from full at `deadline − span` to empty at `deadline`, where `span` is `rules.turnMs` in stage `choose` and `rules.drawDecisionMs` in `drawnDecision`. The ring is a `react-native-svg` stroke that follows the chip outline just outside it, its dash offset driven by `useAnimatedProps` on the UI thread (no Skia canvas per chip). The existing stack alert ring (`chip-alert-ring`) moves out one step so both can show at once. `PlayerChip` gains a `clock` prop, independent of `statusOnChip`, so your own chip shows it too. It is hidden while the deadline is null (the turn settling), so it appears full at the turn's `settle`. Time left comes from the store's `MatchClock` through one shared worklet helper, `activeLeft`, in `src/render/activeClock.ts`: the active time math now in `ringLeft` (`src/render/effects/SlamFx.tsx`) moves there, and the slam ring and `slamFeel.test` import it from the new path. It freezes on pause. Nothing is drawn at the discard, so the color ring and the slam ring keep that spot.
- **AC-10**: Hand bar. On your turn (`view.current === 0` and the deadline non null), a thin bar (testID `clock-bar`) along the top edge of your hand drains over the same span from the same source, in step with your chip ring. Its box is a new `CLOCK_BAR` constant in `src/render/table/layout.ts`, at the top of the hand zone and inside the safe area insets, clear of the BLITZ! button and the Keep button.
- **AC-11**: Urgency. When `CLOCK_URGENT_MS` (3000) or less remains, the ring and the bar switch to the warn color, thicken their stroke, and pulse once per second, with the pulse phase taken from the time left (`left % 1000`, so it beats with the deadline, not the wall clock). On your turn big digits 3, 2, 1 (testID `clock-digits`) show centered just above the hand bar, the digit being `ceil(left / 1000)` for `left > 0`; 0 is never shown (the digits hide at the deadline). A standard drawn decision (3 s) is urgent from its start; a relaxed one (8 s) becomes urgent at 3 s left. The digits are three stacked labels whose opacity a worklet drives (no React state per frame), each popping in briefly. Reduce Motion drops the pulse and the pop (digits appear and hide without animation) and keeps the color, the thicker stroke and the digits, so urgency never reads by color alone.
- **AC-12**: Timeout moment. `Callouts` gains two kinds: `timeUp` (warn tint) and `kept` (calm tint), anchored at the seat like `skipped` (above your hand when it's you). On a `timeout` with stage `choose`, "Time's up!" pops at that seat, then the drawn card or the taken stack flies there as usual. On stage `drawnDecision`, "Kept" shows at the seat as the card settles into the hand. Screen readers hear it politely through `announcePolitely`: "Time's up, you drew 1", "Time's up, you took 4", "Kept" for you, and "{roster name} ran out of time" for a rival (from `seatNames`). That line replaces the usual draw or penalty announcement for the same batch, so nothing is said twice. A rival's "Kept" (not expected, since bots never time out) shows with no announcement. The amount comes from the `cardDrawn` or `penaltyTaken` events in the same batch. All strings live in the `names` tokens.
- **AC-13**: Spoken warning. On your turn with a screen reader on, when the time left crosses `CLOCK_URGENT_MS`, you hear "3 seconds" politely, once per deadline (the worklet calls back to JS through `scheduleOnRN` at the crossing).
- **AC-14**: Result. In Blitz the result panel adds a "Timeouts" line (testID `result-timeouts`) showing your `matchOver` stat `timeouts`, only when it is above 0. `ResultSummary.timeouts` is null in Classic and the line is never rendered there; the runner fills it where it builds the summary from `matchOver` stats, beside `slams`.
- **AC-15**: Report. On each of your timeouts (seat 0 only, by design: rival timeouts are not expected and carry no fairness question) the runner adds a Sentry breadcrumb `clock` with `stage`, `deadline`, `lateMs` (AC-5), `yielded` (a flag the deadline timer sets on the session when it takes the AC-5 yield branch, cleared when it is armed again) and `lateTaps` (AC-5). No other data.

*Proof*
- **AC-16**: Maestro flow. `e2e/clock.yaml` opens a seeded 2 seat Blitz match by deep link (`blitzdeck-dev://match?seats=2&seed=<N>&mode=blitz`, with `MATCH_URL` overridable as in `e2e/slam.yaml`; pick `N` at build time so your turn comes early), waits for `clock-bar` on your turn, does nothing, sees `clock-digits`, then the "Time's up!" callout, and checks your chip's card count went up by one. It runs on an EAS development build.
- **AC-17**: Smoothness. On the iPhone 11 in `pnpm start:go:perf`, a 4 seat Blitz match that includes at least one of your timeouts and one urgent drawn decision shows under 1% janky frames on `JankMonitor`.
- **AC-18**: Playtest. Two Blitz matches at each difficulty on a phone, plus one with VoiceOver on. Record here whether 6 s and 3 s feel right and whether the relaxed 15 s and 8 s are enough. A change to the defaults is a ruleset change (engine version bump), made only from this playtest.

## Decision

**Chosen option**: Option 1: a draining ring on the active seat's chip plus a hand bar on your turn, urgent in the last 3 seconds, with a late timer yield for fairness and a relaxed clock for screen readers.

The engine rule is spec 0002's, unchanged; this spec makes it visible, readable at speed, and fair on a slow phone.

**Implementation skills**:
- `reanimated-skia-performance` (`andreev-danila/skills`, `.agents/skills/reanimated-skia-performance/`): ring and bar progress as shared values from the active clock, the digits opacity worklet, jank checks. Use only what fits Reanimated 4.7, worklets 0.13 and Skia 2.14.
- `expo-animation` (`expo/skills`, `.agents/skills/expo-animation/`): the urgent pulse, the callouts, Reduce Motion fallbacks.
- `game-ui-ux` (`gamedev-skills/awesome-gamedev-agent-skills`, `.agents/skills/game-ui-ux/`): event driven HUD, timer readability, accessibility minimums for timed play.
- `expo-dev-client` (`expo/skills`, `.agents/skills/expo-dev-client/`): the EAS development build for the Maestro flow and the playtest.
- `impeccable` (`pbakaus/impeccable`, `.agents/skills/impeccable/`): critique of the ring, bar and urgency.

**Calls made in the design pass** (pick, why, runner up):
- The ring hides while the turn settles and appears full at `settle`, because the engine has no deadline then. Runner up: show a full static ring during the settle (a ring that sits still for 0.6 s and then starts reads as lag).
- One urgency rule (time left at or under 3 s) covers turns and drawn decisions, so the drawn decision is urgent from its start without a special case. Runner up: a separate look for drawn decisions.
- The simulation idles 10% of decisions so both timeout stages are exercised in every run. Runner up: a dedicated timeout scenario suite only (misses timeouts mixed with slams, stacks and powers).
- The relaxed clock is a match wide ruleset override, not a per seat field, since bots act well inside 6 s and a new engine field buys no visible difference. Runner up: per seat `turnMs` (engine change and version bump for nothing).
- The relaxed values are 15 s and 8 s: enough to swipe through a 7 card hand with VoiceOver and act, still a clock. Runner up: no clock under a screen reader (the twist disappears). The playtest (AC-18) checks them.
- The yield applies to every deadline the timer runs, not just the turn clock: one rule in one place, and slam closes and BLITZ! deadlines gain the same help. Runner up: turn clock only (two code paths).
- A tap that lands after your timeout is dropped silently: a shake would read as "you did something wrong" when the clock decided it. Runner up: shake (today's not your turn behavior).
- The active time math the slam ring uses (`ringLeft` in `SlamFx.tsx`) moves into `src/render/activeClock.ts`, read by the slam ring, the chip ring and the bar, so they can never disagree. Runner up: copy it (drifts).
- The chip ring is an SVG stroke driven by animated props, not Skia: the chip already draws with `react-native-svg`, and four extra Skia canvases cost more than a stroke. Runner up: one Skia canvas per chip.
- Bots cannot time out even under a JS stall: bot moves sit in the runner's queue at `settle.at + think`, and `catchUp` runs everything due in active time order, so a bot move always applies before a later deadline tick.
- Haptics wait for #13, which owns haptics, the silent switch and their settings toggle. This spec lists the moments for it (Follow-up).
- The urgent stroke is thicker as well as warn colored, so a rival's ring under Reduce Motion still has a cue beyond color.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

### Data model sketch (confirmed)

No new engine state. The clock uses fields spec 0002 already defined.

| Entity | Fields used or added | Notes |
|---|---|---|
| `MatchState.turn` (engine, existing) | `stage`, `deadline: number \| null` | `deadline` set at `settle`, null while settling, always null with the clock off |
| `SeatStats` (engine, existing) | `timeouts: number` | `choose` timeouts only |
| `timeout` event (engine, existing type) | `{ type, at, seat, stage: 'choose' \| 'drawnDecision' }` | Followed in the same batch by `cardDrawn` (reason `timeout`), `penaltyTaken`, or `penaltyBounced` |
| `Ruleset` (engine, existing) | `twists.shotClock`, `turnMs` (6000), `drawDecisionMs` (3000) | Relaxed: 15000 and 8000 by override |
| `MatchRunnerDeps` (`src/match/runner.ts`) | adds `screenReaderOn(): boolean` | Read at each session start |
| `ResultSummary` (`src/stores/matchStore.ts`) | adds `timeouts: number \| null` | Null in Classic |
| Constants (`src/match/budget.ts`) | `BUDGET.timeout` 400, `CLOCK_URGENT_MS` 3000, `RELAXED_TURN_MS` 15000, `RELAXED_DRAW_MS` 8000 | |
| Tokens (`src/ui/theme/tokens.ts` and `docs/DESIGN.md`) | clock ring calm and warn colors, calm and urgent stroke widths, pulse period, digit size, `names` strings ("Time's up!", "Kept", "Timeouts", spoken lines) | The drift test keeps them in step |

### State transitions

- Turn clock: `none (awaitingSettle) → running (settle sets deadline) → stopped (a move by the seat, a winning slam, or firePower) | timed out (tick at deadline)`. Both stopped and timed out lead to the next `awaitingSettle`; `firePower` returns to the same seat and restarts it in full.
- Look: `hidden → calm (more than 3 s left) → urgent (3 s or less) → hidden (deadline cleared)`. Pause freezes either running look.
- Late timer: `armed → fired on time → ticks run` or `armed → fired late → yield once → ticks run`.

### API surface

| Function | Inputs | Outputs | Called by | Key errors |
|---|---|---|---|---|
| `clock` slot `onSettle(ctx)` (`src/engine/rules/clock.ts`) | settle context | sets `turn.deadline` | `settle` in `apply.ts` | none |
| `clock` slot `onTick(ctx)` | tick context | `timeout` plus draw, take or bounce events; turn ends | tick step 4 in `apply.ts` | none (runs only when `turn.deadline === at`) |
| `createMatch(setup)` (existing) | ruleset with `turnMs`, `drawDecisionMs`, `slamWindowMs` | state | runner, tests | throws when either clock is not above `slamWindowMs` |
| `activeLeft(clock, uiNowMs, deadline)` worklet (`src/render/activeClock.ts`, moved from `ringLeft`) | `MatchClock`, UI time, deadline | ms left in active time | slam ring, chip ring, hand bar | none |
| `screenReaderOn()` (`src/services/screenReader.ts`) | none | cached boolean | `useMatchRunner` deps | none (false until the first answer arrives) |
| `runner` deadline timer (existing, changed) | stored `wallTarget` | runs due ticks, maybe after one yield; sets `yielded`, `lateMs` | wall timer | none |
| `PlayerChip` `clock` prop (new) | `boolean` | shows the ring when this chip's seat is current and the deadline is set | `Opponents`, your chip in `MatchScreen` | none |

### Value sourcing

| Action | Value produced or displayed | Source |
|---|---|---|
| `settle` | `turn.deadline` | `settle.at + rules.turnMs` or `+ rules.drawDecisionMs` (spec 0002) |
| timeout | who times out, which stage | `state.current`, `turn.stage` at the tick |
| timeout | draw 1, or the stack amount | `state.penalty` aimed at the seat, else 1 (spec 0002 AC-21) |
| chip ring, hand bar | fraction left | `(deadline − activeNow) / span`; `deadline` from `view.turn.deadline`, `activeNow` from the store's `MatchClock` plus UI time, `span` from `view.rules` by `view.turn.stage` |
| chip ring | which chip | `view.current` |
| urgency, digits | time left, which digit | the same time left, against `CLOCK_URGENT_MS`; digit is `ceil(left / 1000)` |
| "Time's up!" line | amount drawn or taken | the `cardDrawn` and `penaltyTaken` events in the timeout batch |
| rival line | rival name | `seatNames` in the store |
| relaxed clock | screen reader on | `AccessibilityInfo` through `screenReaderOn()` at session start |
| result line | your timeouts | `matchOver` stats `timeouts` for seat 0 |
| breadcrumb | `lateMs`, `yielded`, `lateTaps` | `deps.clock()` at fire minus the stored `wallTarget`; the session flag set by the yield branch; the count of taps dropped after your timeout (AC-5) |
| relaxed clock | the ruleset that carries it | the `resolveRules` overrides at session start, stored in `state.rules` |
| winner's clock after a slam | the slammer's deadline | that winning slam's `settle.at + turnMs` (spec 0002) |

### Key invariants

- With the clock off, `turn.deadline` is null in every state, and Classic play, replays and arena numbers are unchanged.
- `turnMs` and `drawDecisionMs` are always greater than `slamWindowMs`.
- A bot's longest decision delay is below `drawDecisionMs`, so no bot ever times out, and a JS stall cannot change that (bot moves apply in active time order in `catchUp`).
- The ring, the bar and the slam ring read active time through one helper; React state never drives a frame of them.
- No clock visual is ever drawn at the discard.
- The deadline timer yields at most once per deadline.

### Security model

Offline single player; no accounts, no network, no personal data. The breadcrumb carries timing values only. Online play (Deferred) will need the server to stamp `settle` and every deadline (spec 0002 Consequences).

### Configuration required

None. No new environment variables or credentials.

### Critical test scenarios

- Happy path: a Blitz match where you let the clock run out; "Time's up!", you draw 1, the next seat's ring starts at its settle. Verifies **AC-1**, **AC-9**, **AC-12**, **AC-16**.
- Timeout under a stack takes it; shielded, it bounces. Verifies **AC-1**, **AC-2**.
- Drawn decision timeout keeps the card, shows "Kept", counts no timeout. Verifies **AC-1**, **AC-12**, **AC-14**.
- Color picker open, aim mode on, or a slide in progress at zero: each closes, nothing is sent, the timeout applies. Verifies **AC-6**.
- A 300 ms late deadline fire with a tap stamped 30 ms before it delivered during the yield: the tap applies; a tap after the timeout is dropped silently and counted. Verifies **AC-5**, **AC-15**.
- Pause at 2 s left for 10 s: no timeout during pause, the timeout lands 2 s after resume. Verifies **AC-8**.
- VoiceOver on at match start: 15 s turns, "3 seconds" heard once; turning VoiceOver off mid match keeps 15 s until the next match. Verifies **AC-7**, **AC-13**.
- Arena with the clock pinned on: bands hold, zero timeouts. Verifies **AC-4**.
- Classic: no ring, no bar, no "Timeouts" line, the golden replay identical. Verifies **AC-1**, **AC-14**.

## Build plan

Skateboard: the first slice makes the clock real in the engine, the second proves bots live inside it, the third makes it playable on your phone in its plainest form, then the feel, then the proof. Step 1 turns the clock on in Blitz with nothing on screen, so merge the branch only after step 3.

1. **Engine.** `clock.ts` (deadlines at settle, tick step 4, both stages, stack and shield), the `createMatch` check, the slot flip, `ENGINE_VERSION`, the rule tests, the random policy idle and the instant runner advance, the simulation suite. Confirm the golden Classic replay first. Satisfies **AC-1** to **AC-3**.
2. **Bots hold.** The longest think test, `shotClock: true` pinned in the 0007, 0008 and 0009 arena suites, zero timeout assertions, the parity match with the clock on. No dial changes; if a band fails, stop and bring it back to `/architect`. Satisfies **AC-4**.
3. **Play it, plain.** The timeout batch path and `BUDGET.timeout`, closing the picker, aim, slide and held tap on your timeout, the late timer yield, the shared active time helper, a plain chip ring and hand bar, plain "Time's up!" and "Kept" callouts with their spoken lines, the screen reader service and relaxed clock, the "Timeouts" result line, the breadcrumb, and the pause test. Satisfies **AC-5** to **AC-10**, **AC-12**, **AC-14**, **AC-15**.
4. **Feel.** The ring styling, warn color, thicker stroke and pulse, the 3, 2, 1 digits, the spoken "3 seconds", Reduce Motion behavior, and the new tokens and strings in `tokens.ts` and `docs/DESIGN.md`. Satisfies **AC-11**, **AC-13**.
5. **Proof.** Component and runner tests for the scenarios above, `e2e/clock.yaml` on a development build, the iPhone perf run, the playtest (including VoiceOver), and an Impeccable critique of the ring and urgency (deferred, like spec 0009's, if no simulator is available). Satisfies **AC-16** to **AC-18**.

## Consequences

**Positive**:
- Blitz gains its pace twist with no new control: the clock sits on chips you already read for whose turn it is.
- Every timeout is a `tick` in the move log, so a disputed one replays exactly, and the breadcrumb says whether the phone stalled.
- The yield helps every deadline (slam closes and BLITZ! too) on slow phones, and the breadcrumb shows how often stalls happen at all.
- Bot balance is untouched and guarded by a test.

**Negative / tradeoffs**:
- The yield is best effort: JS does not promise that a zero delay timer runs after queued `scheduleOnRN` work, and a tap still in the touch pipeline is not helped, so an in time tap can still lose on a stalled phone. The breadcrumb measures how often; the stronger fix (not counting stalled time) is a Follow-up.
- A screen reader player gets a slower Blitz than everyone else; it is not the same game, and it is fixed for the match.
- The ring hides during each settle (about 0.6 s), so between turns no clock shows.
- Your own chip is bottom left, away from your thumb; the hand bar exists to cover that, which means two clock visuals on your turn.
- Step 1 makes Blitz timed before the clock is visible, so the branch cannot merge mid build.
- `simulate`'s random policy stream changes once with the clock on (the idle roll), so simulation numbers for Blitz shift. The arena draws no RNG for the clock and bots never time out, so arena numbers do not.

**Neutral**:
- `ENGINE_VERSION` changes; replays from before are marked old.
- `MatchRunnerDeps`, `ResultSummary`, the budget table and the tokens gain clock fields.
- Spec 0002's rules are unchanged; this spec adds only the `createMatch` check.

## Follow-up

- [ ] #12 Hot Potato Bomb: test that a timeout keeps the bomb with its holder (spec 0002 AC-24), and that the fuse readout never collides with the chip ring.
- [ ] #13 Sound, music & haptics: a light tick each second in the last 3 s on your turn, a heavier one and a buzzer sound on your timeout, a softer cue for "Kept".
- [ ] #14 Tutorial: teach the ring, the 3, 2, 1, and the drawn card's 3 s.
- [ ] Deferred Accessibility pack: an adjustable clock (this spec's relaxed clock is the screen reader floor, not the setting).
- [ ] Spec 0004 Follow-up "#11 Shot Clock: decide whether a long JS stall should cap active time advance" closes with AC-5 (yield, no cap); revisit the frame step cap only if the AC-15 breadcrumbs show unfair timeouts.
- [ ] Spec 0008 Follow-up "#11 Shot Clock: aim mode must respect the turn clock" and spec 0009 Follow-up "#11 Shot Clock: the ring and the clock never fight for the same spot" close with AC-6 and AC-9.
- [ ] Record the AC-18 playtest verdict on 6 s, 3 s, 15 s and 8 s here.
