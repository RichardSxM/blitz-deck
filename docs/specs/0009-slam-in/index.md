# 0009. Slam-In: tap the twin, stamped at touch down, against bots that notice and react

**Date**: 2026-12-04
**Status**: In Progress

## Summary

This spec builds Slam-In, the twist spec 0002 already wrote the rules for (AC-22, AC-23), and decides everything a player and a bot touch. You slam by tapping your twin card in your hand, which lights up the moment a window opens, and your tap is timed from when your finger touched the glass, measured on the UI thread (the native thread that draws frames, never blocked by game logic). Each colored card has exactly two copies, so only one seat can ever hold the twin: the real races are your slam against the next player's move, and a bot's slam against yours. Bots roll a seeded "did I notice" chance and a reaction time per difficulty and personality, tuned so a bot's slam cancels your turn play rarely on Easy, about half the time on Normal and most of the time on Hard. The window shows as a quiet draining ring after every slammable play, loud only when you hold the twin; a win plays a short, big SLAM! beat, and missed slams and cancelled moves say so clearly.

## Requirements

**User stories**:
- As a player, I want to slam my twin with the same tap I use to play, so that I can react in a split second without hunting for a control.
- As a player, I want to see at a glance when I hold the twin and how long the window has left, so that the race is about reaction, not scanning my hand.
- As a player, I want my slam timed from when I touched the screen, so that a busy phone never makes a fast slam lose.
- As a player, I want bots to slam fairly and differently by difficulty and personality, so that slams against me feel beatable and rivals feel distinct.
- As a player, I want to know when I won, was too slow, or had my move cancelled by a slam, so that the outcome never looks like a bug.
- As a screen reader user, I want to hear when I hold the twin and slam with an action, so that the signature twist is not sighted only.

**Acceptance criteria**:

*Engine*
- **AC-1**: Slot built. `src/engine/rules/slam.ts` implements spec 0002 AC-22 and AC-23 exactly as written (window at `settle`, claims valid when `opensAt ≤ at < closesAt` even below `now`, earliest claim wins, exact ties by the seeded RNG, held moves, a slammed Draw 2 on a stack, after a chain only the last card, a slam cannot be slammed, no window after a slam, a Wild, a Wild +4, a Bomb, or a match ending play). A winning slam that skips seats emits `turnSkipped` for each seat that lost its turn (add it if the reducer does not already). The slot sets `built: true`, so Blitz mode gains Slam-In on its own (spec 0007 AC-3) and Classic is unchanged. `ENGINE_VERSION` goes up by one; the golden Classic replay from spec 0007 AC-1 is regenerated under the new version with identical moves, states and events.
- **AC-2**: Twin helpers. The engine exports `slamTwin(view): CardId | null`: the card in the viewing seat's hand with the same color and face as `slamWindow.target`, when a window exists (pending or open), the seat is not `playedBy`, and the seat has no claim yet; else null. (Each colored card has exactly 2 copies, so at most one seat at the table holds the twin, and two claims in one window happen only in crafted engine tests.) `legalPlays(view).slammable` is `slamTwin(view)` when the window is open at `view.now` (`opensAt ≤ now < closesAt`), else null. A property test asserts spec 0002 AC-18 for slams: a claim with `slammable` at any `at` in `[opensAt, closesAt)` is accepted, and every accepted claim's card was `slammable`.
- **AC-3**: Rule tests. Scenario tests cover: a tie broken by the RNG (and the same winner on replay); a held move beaten by an earlier claim (`heldMoveRejected`, the dropped move undone); a held move earlier than every claim winning and the claims dropped; a claim and a held move at the same `at` (the claim wins); a slammed Draw 2 on a pending stack; a slam after a chain targeting only the last card; no window after a slam, a Wild, a Wild +4, or a match ending play; a window opening when no seat holds a twin; a held `firePower` dropped by a slam leaving the meter full; a winning slam adding 1 to the meter and to `stats.slams`; and the slam codes spec 0002 verify left untested (`NO_SLAM_WINDOW`, `NOT_A_TWIN`, `ALREADY_CLAIMED`, `OWN_PLAY`, `MOVE_ALREADY_HELD`, plus `METER_NOT_FULL` and `NO_POWER` if #8 and #9 have not already covered them), each leaving state unchanged and drawing no RNG.
- **AC-4**: Simulation. `simulate`'s random legal policy, for any seat whose `legalPlays` has `slammable`, claims half the time (the instant runner already asks such seats). 1000 seeded matches at 2, 3 and 4 seats with every built twist on reach `phase: 'over'` with no rejected move, card conservation after every move, at most one `slamWon` per window, and `view` never showing another seat's claim, inside the existing 10 second Jest budget (measure it in build step 1; if it does not fit, cut the count per seat size and note it here).

*Input and timing*
- **AC-5**: UI thread stamps. Taps on hand cards and on the draw pile record `performance.now()` in the tap gesture's touch down callback on the UI thread, and send that stamp to the runner only when the touch ends as a tap (a slide to chain or a flick never sends a tap). The runner always calibrates a clock offset at match start: it takes 5 UI to JS round trips and, from the shortest, sets offset = the JS time at the round trip's midpoint minus the worklet's time. It adds that offset to every UI stamp before converting to active match time. (No device proof gates the build; AC-21 checks it on a real phone.) A stamp whose touch began before a pause and ended after resume is dropped (nothing sent). BLITZ!, Keep, the color picker and the fire control stay JS stamped (spec 0004 AC-16).
- **AC-6**: Slam routing. While `slamTwin(view)` for seat 0 is non null, a tap on that card sends `slam`, never a play, including when you are the next seat. A slam's `at` comes from `slamStampToActive`: the stamp converted to active time with no raise to `state.now`, then clamped to `[opensAt + SLAM_FLOOR_MS, closesAt − 1]` (`SLAM_FLOOR_MS` = 150), so no claim is ever faster than a human can react. If the window is still pending (the played card is still landing), the tap is held and sent right after that window's `settle` at `opensAt + SLAM_FLOOR_MS`. At one `settle`, a held slam is sent before a held turn tap. An armed BLITZ! rides along (`blitz: true`) when the slam leaves exactly 1 card; since `blitzArmed` clears when it is not your turn, this only happens when you are the next seat, and otherwise you call BLITZ! in the 2 s window after the slam. Taps on other cards during a window behave as today: held move rules for the current seat (spec 0002 AC-23), a shake otherwise.
- **AC-7**: Close and late taps. The window's close `tick` waits `INPUT_GRACE_MS` (80 ms) of wall time past `closesAt`, as other deadlines do; there is no extra hold for a finger still down. The runner tracks `lastTwin` and `lastClosesAt` for 900 ms of wall time after a window closes. A tap on `lastTwin` in that time whose touch down is at or after `lastClosesAt`, or whose release reaches the runner after the close `tick` ran, sends nothing and counts as `late` (AC-14). Any other tap is handled normally. After the close `tick`, when the turn is in `awaitingSettle` (a slam won or a held move applied), the runner schedules the `settle` with that batch's budget (`scheduleSettle`), as it does after seat moves; today ticks only publish.

*Bots*
- **AC-8**: Slam roll. A `settle` opened a window when `state.slamWindow?.opensAt === at` after it applies (the runner's `afterSettle` and the arena use this same test). At such a settle, before the late BLITZ! rolls and the turn decision, the one bot seat (if any) whose `slamTwin(view)` is non null draws from its own seat stream. Per seat stream the order is fixed: the slam roll, then its late BLITZ! roll, then its turn decision and think time. The slam roll draws the notice roll (`nextFloat < SKILLS[difficulty].slamNotice`); if noticed, the base reaction (uniform integer in `slamReactMs`, both ends included); then the pace (uniform float in `STYLES[personality].slamPace`). The delay is `round(base × pace)`, capped at `slamWindowMs − 1`. The bot enqueues a `slam` entry at `opensAt + delay`. A bot that is the current seat and noticed makes no turn decision at this `settle` (its slam takes the turn); one that did not notice decides as usual, and its move may be held. Queue order at equal `at`: `late`, then `slam`, then `turn`, then seat. Right before it applies (after due ticks), a `slam` entry is dropped silently if the window is gone or its card is no longer `slammable`, and a `turn` entry is dropped silently if `state.current` is no longer its seat or the stage no longer accepts its move (a slam took the turn, or its held move was dropped); a dropped entry is never rolled again, and the bot decides afresh at its next turn's `settle`. The arena applies the same drops. Today `runBotEntry` throws on a rejected bot move, so these drops must happen before `apply`. `slip` does not apply to slams. With Slam-In off, nothing is drawn, so Classic bots and every arena suite without `slamIn` make exactly the same moves at the same `at` as before. The pure roll lives in `src/bots/policy.ts` (`slamDelay(id, difficulty, view, rng): number | null`), shared by the runner and the arena.
- **AC-9**: Starting dials (tunable only under AC-10 and AC-11):

  | Dial | Easy | Normal | Hard |
  |---|---|---|---|
  | `slamNotice` | 0.6 | 0.85 | 0.97 |
  | `slamReactMs` | [650, 1100] | [450, 700] | [350, 650] |

  | Dial | Volt | Nova | Pixel |
  |---|---|---|---|
  | `slamPace` | [0.85, 0.95] | [1.05, 1.2] | [0.8, 1.25] |

- **AC-10**: Arenas. The arena mirrors AC-8 (the slam roll at window opening settles, the `slam` queue kind, the staleness drop), and the runner parity test drives one 4 seat Blitz match with slams through both and compares the moves. The Classic arena suites pass with no change. The spec 0007 Blitz arena suites (0007 AC-21) and the spec 0008 balance suite (0008 AC-22) add `slamIn: true` to their pinned twists and must still pass their bands. Tuning to pass may change only `slamNotice`, `slamReactMs` and `slamPace`; no existing `STYLES` or `SKILLS` value changes. Reported (not asserted): slams per match, slam wins per personality, and held moves dropped. If a band cannot be met by slam dials alone, the slam design comes back to `/architect`; the tests never change to fit.
- **AC-11**: Race targets. The real contest: a bot holds the twin and you are the next seat. A fast pure test races `slamDelay` (over 2000 seeded windows, the 3 personalities equally) against your scripted held play at 600 ms after opening. The share of windows where the bot's slam cancels your play is at most 20% on Easy, 40% to 60% on Normal, and 70% to 90% on Hard. The other contest (you hold the twin, the next bot's turn move is held) is set by the existing personality `thinkMs`, which this feature does not tune; the test reports (does not assert) how often a scripted 450 ms claim beats each personality's think time.

*On the table*
- **AC-12**: Window cue. On every `slamWindowOpened`, a thin ring (testID `slam-ring`) drains around the discard pile from `opensAt` to `closesAt`, driven on the UI thread from those times. When you hold the twin (`store.slam.twin` non null), the ring turns bright and pulses, and your twin lifts and pulses in its own color, for the whole open span, also on your own turn. Both end at `slamWindowClosed`. Nothing lights while the window is pending (the card still landing); the twin lights at `slamWindowOpened`. After your own play only the quiet ring shows (you can't slam your own card). No cue shows when the window never opens. On pause the ring freezes: the runner publishes its clock origin and paused total to a shared value that pause and resume update, and the ring reads from it. Reduce Motion keeps the drain and the lift, with no pulse.
- **AC-13**: Win moment. On `slamWon` a "SLAM!" callout pops at the slammer (above your hand when it's you, with your reaction time under it, for example "312 ms", AC-17), the card snaps from the slammer to the pile in 240 ms with a shockwave burst where it lands, the turn marker jumps to the slammer, and every seat named by a `turnSkipped` event in the same batch flashes "Skipped". The `slamWon` budget is 600 ms. When the slam ends the match (the slammer goes out), the `slamWon` beat plays first and `matchOver` follows it in the same batch, never overlapping. Effects follow spec 0003's tier rules and particle limits. Reduce Motion replaces the pop, snap and burst with short fades inside the same budget. Screen readers hear it politely ("Volt slammed", "You slammed, 312 milliseconds").
- **AC-14**: Missed slam. Your twin springs back into the hand with the label "Too slow" in two cases: your tap was `late` (AC-7); or your claim was sent and the next seat's held move had an earlier `at`, so it applied at close and your claim was dropped (no `slamWon`; the runner knows because the window closed with `winner: null` while `myClaimAt` was set). The label shows for 900 ms and is announced politely. (No "Beaten" outcome exists: only one seat can hold the twin.)
- **AC-15**: Held move. When your move is held (`moveHeld` for seat 0), the played card waits lifted above the hand with a queued look (dimmed glow, no flight), or the draw pile shows a queued pulse for a held draw, until the window closes. If it applies, it flies as usual. On `heldMoveRejected` for you, the card drops back into the hand and "Slammed!" shows at your seat for 900 ms, announced politely. Aim mode (spec 0008 AC-12) and any in progress slide end when a slam takes your turn.
- **AC-16**: Accessible slam. When a window opens and you hold the twin, screen readers hear "Slam window, you hold the twin" (politely, once per window). While `slammable` is set, the twin card's label adds "twin" and it offers the accessibility action "Slam", which sends the same `slam` as a tap, stamped on JS when the action arrives and clamped the same way (AC-6). The window length is the same 1.2 s for everyone. No announcement when you don't hold the twin.
- **AC-17**: Result and reaction time. In Blitz the result panel adds a "Slams" line for you, the `matchOver` stats value `slams`. `ResultSummary.slams` is null in Classic and the line is not rendered. Your reaction time on a win is your winning claim's `at` (after the AC-6 clamp, so never under 150 ms) minus that window's `opensAt`, both held by the runner.
- **AC-18**: Report. For every window in which you claimed or had a held move, the runner adds a Sentry breadcrumb `slam` with `opensAt`, `closesAt`, your `at`, the stamp lag in ms, and the outcome (`won`, `late`, `heldBeatYou`, `heldApplied`, `heldDropped`). No other data.

*Proof*
- **AC-19**: Maestro flow. `e2e/slam.yaml` opens a seeded 4 seat Blitz match by deep link where you hold the twin of a bot's early play, waits for `slam-ring`, taps the lit twin, and checks the "SLAM!" callout and that your hand shrank by one. It runs on an EAS development build.
- **AC-20**: Smoothness. On the iPhone 11 in `pnpm start:go:perf`, a 4 seat Blitz match with at least 3 slam windows you hold the twin for (one win, one "Too slow") shows under 1% janky frames on `JankMonitor`.
- **AC-21**: Playtest. You play at least 2 Blitz matches at each difficulty on the iPhone and confirm: the twin is obvious the moment a window opens, bot slams cancelling your plays feel like the AC-11 targets at each difficulty, your slams are timed right on a real phone (the calibrated clock: a quick tap shows a plausible reaction time, never under 150 ms by more than the clamp), sliding a chain never slams by accident, and every outcome (won, too slow, slammed) reads at a glance.

## Decision

**Chosen option**: Option 1: tap the lit twin card, stamped on the UI thread at touch down and committed on release, with bots that roll a seeded notice chance and a reaction delay at window open.

The engine already decides who wins; this spec makes the inputs to that decision fair (human stamps from the glass, bot delays from tuned seeded dials) and makes every outcome readable.

**Implementation skills**:
- `expo-animation` (`expo/skills`, `.agents/skills/expo-animation/`): the touch down and release tap gesture, the twin lift and pulse, the spring back, Reduce Motion fallbacks.
- `reanimated-skia-performance` (`andreev-danila/skills`, `.agents/skills/reanimated-skia-performance/`): worklet stamping with `performance.now()`, the ring drain as a shared value, jank checks. Use only what fits Reanimated 4.7, worklets 0.13 and Skia 2.14.
- `react-native-skia` (`tristanmanchester/agent-skills`, `.agents/skills/react-native-skia/`): the draining ring and the shockwave burst.
- `game-ui-ux` (`gamedev-skills/awesome-gamedev-agent-skills`, `.agents/skills/game-ui-ux/`): event driven HUD cues and accessibility minimums for a timed action.
- `expo-dev-client` (`expo/skills`, `.agents/skills/expo-dev-client/`): the EAS development build for the Maestro flow and the playtest.
- `impeccable` (`pbakaus/impeccable`, `.agents/skills/impeccable/`): critique of the window cue and the win moment.

**Calls made in the design pass** (pick, why, runner up):
- The bot slam is a pure roll in `src/bots/policy.ts`, not a scored candidate: slamming a twin is nearly always right, so the only interesting dials are whether the bot notices and how fast it is. Runner up: score slam against holding (personality weights), revisit if playtests want a bot that saves twins.
- Pace multiplies the base reaction (`round(base × pace)`) rather than adding an offset, so Pixel's wide swing scales with difficulty. Runner up: an additive ms offset per personality.
- `slamDelay` is shared by the runner and the arena, so the arena's numbers are the app's numbers. Runner up: duplicate the roll in the arena (drifts).
- Early taps (card still landing) are held and claimed at `opensAt`, the same way a held turn tap works today. Runner up: ignore early taps (felt like lost input).
- No extra hold of the close `tick` for a finger still down (cross check): only taps that start in the last ~80 ms of a 1.2 s window can lose to their own length, and a hold would have to reach every path that runs ticks, plus pause. Runner up: hold up to 250 ms (rejected as the riskiest runner change).
- Every human claim is clamped to at least `opensAt + 150 ms` (cross check): pre tapping a landing card would otherwise always beat a bot's held move (bots think at least 300 ms) and show "0 ms". Runner up: stamp early taps at `opensAt`.
- The clock offset is always calibrated (cross check), so no device proof gates the build behind a cloud build. Runner up: prove first, calibrate only on failure.
- Only hand cards and the draw pile move to UI thread stamps, because those are the inputs that race claims (slams and held moves). The other controls never race and stay JS stamped. Runner up: move every control (more native work, no fairness gain).
- The window cue shows on every slammable play, since windows open regardless of hands; it reveals nothing and teaches the rhythm. Only the loud form depends on your own hand.
- Bot reaction is measured from `opensAt` (the moment the card lands), like the human's reaction time, so both sides race from the same instant.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

### Data model sketch (confirmed)

All plain JSON in memory. Nothing is persisted. The engine's state shape is unchanged (spec 0002 already holds `slamWindow`, `heldMove`, `stats.slams`).

| Entity | Fields | Lives in | Notes |
|---|---|---|---|
| `slamTwin(view)` | returns `CardId \| null` | `src/engine/` (exported) | AC-2; timing free |
| `LegalPlays.slammable` (filled) | `CardId \| null` | engine | AC-2; open window only |
| `SkillDials` (extended) | `slamNotice: number`, `slamReactMs: readonly [number, number]` | `src/bots/tuning.ts` | AC-9 values |
| `StyleWeights` (extended) | `slamPace: readonly [number, number]` | `src/bots/tuning.ts` | AC-9 values |
| `BotEntry.kind` (extended) | `'turn' \| 'late' \| 'slam'` | `src/match/runner.ts`, mirrored in `src/bots/arena.ts` | order `late`, `slam`, `turn`, seat |
| Runner session (extended) | `heldSlam: { cardId } \| null`, `myClaimAt: number \| null`, `lastTwin: { cardId, closesAt, untilWallMs } \| null`, `clockOffsetMs: number` | runner | `heldSlam` and `myClaimAt` cleared at each window close; `lastTwin` kept 900 ms after |
| `MatchStoreState.slam` | `{ target: CardId, opensAt: number \| null, closesAt: number \| null, twin: CardId \| null, mine: 'none' \| 'claimed' \| 'won' \| 'late', reactMs: number \| null } \| null` | `src/stores/matchStore.ts` | null when no window; `late` also covers a held move that beat you |
| Clock shared value | `{ originMs, pausedTotalMs, pausedAtMs, offsetMs }` | runner → `render/` | drives the ring on the UI thread, frozen on pause |
| `MatchStoreState.held` | `{ kind: 'card', cardId } \| { kind: 'draw' } \| null` | `src/stores/matchStore.ts` | your queued move, AC-15 |
| `ResultSummary` (extended) | `slams: number \| null` | runner | null in Classic |
| Budget (extended) | `slamWon: 600`, `slamWindowOpened: 0`, `slamWindowClosed: 0`, `moveHeld: 0`, `heldMoveRejected: 300` | `src/match/budget.ts` | |
| Constants | `SLAM_FLOOR_MS = 150`, `LATE_TAP_MS = 900`; tokens: snap 240 ms, label 900 ms, strings "SLAM!", "Too slow", "Slammed!", "Skipped", "Slams", "Slam window, you hold the twin" | `budget.ts`, `tokens.ts`, `docs/DESIGN.md` | drift test |

### State transitions

- Window (engine, spec 0002): `none → pending` (slammable play) `→ open` (`settle`) `→ resolved` (close `tick`).
- Your slam (`store.slam.mine`): `none → claimed` (tap or held early tap sent) `→ won` (close, `slamWon` for you) `| late` (close with `winner: null`: a held move beat you); `none → late` (a tap on `lastTwin` within 900 ms after close, AC-7). Reset when the next window opens.
- Your held move (`store.held`): `null → card | draw` (`moveHeld` for you) `→ null` (applied at close, or `heldMoveRejected` with "Slammed!").
- Close `tick` timing: `closesAt + 80 ms` wall (the existing grace), then `scheduleSettle` if the turn waits for one.
- Bot entries at apply: due ticks run, then a stale `slam` or `turn` entry is dropped silently (AC-8).
- Bot at a window opening `settle`: `no twin` (nothing drawn) `| notice roll → missed` (decides its turn if current) `| noticed → slam queued at opensAt + delay` (no turn decision if current).

### API surface

| Function | Inputs | Output / effect | Called by | Errors |
|---|---|---|---|---|
| `apply(state, slam)` (engine) | `seat`, `card`, `blitz?`, `at` | spec 0002 AC-22, AC-23 | runner, arena, simulate | `NO_SLAM_WINDOW`, `NOT_A_TWIN`, `ALREADY_CLAIMED`, `OWN_PLAY`, `TWIST_DISABLED` |
| `slamTwin(view)` (engine) | `PlayerView` | `CardId \| null` | runner, bots | none |
| `legalPlays(view).slammable` | `PlayerView` | `CardId \| null` | runner, bots, simulate | none |
| `slamDelay(id, difficulty, view, rng)` (`src/bots/policy.ts`) | bot id, difficulty, view, seat stream | delay ms or null | runner, arena, AC-11 test | none (pure) |
| `runner.tapCard(cardId, stampMs)` (routing extended) | card, UI thread touch down stamp | slam (AC-6) or today's play path | `render/table/Hand` | engine reject → shake plus breadcrumb |
| `runner.tapDraw(stampMs)` (stamp source changed) | UI thread touch down stamp | as today | `render/table/Piles` | as today |
| `slamStampToActive(s, stampMs)` (runner internal) | UI stamp | `at` clamped to `[opensAt + 150, closesAt − 1]`, no raise to `now`; null if the touch spanned a pause | slam path | none |
| clock calibration (runner, match start) | 5 UI to JS round trips via `scheduleOnUI` / `scheduleOnRN` | `clockOffsetMs` | runner | none |
| `runner.slam()` | none | the accessibility "Slam" action, JS stamped (AC-16) | `render/cards/Card` accessibility action | ignored when `slammable` is null |
| Hand tap gesture (changed) | touch down and end | stamps at touch down on the UI thread, sends on tap end | `render/table/Hand.tsx` | a slide or flick sends no tap |

### Value sourcing

| Action | Value | Source |
|---|---|---|
| window cue | open, start, end | `slamWindowOpened` event (`opensAt`, `closesAt`) → `store.slam` |
| window cue | do I hold the twin | `slamTwin(view)` for seat 0 → `store.slam.twin` |
| ring drain | progress per frame | UI thread `performance.now()` against `opensAt`/`closesAt` converted to wall time by the runner's clock (origin and paused total) |
| twin highlight color | glow color | the twin card's color from `cardOf` and the card tokens |
| slam move | `card` | `store.slam.twin` (the same as `slamTwin`) |
| slam move | `at` | touch down stamp from the worklet (AC-5), converted to active time; `opensAt` for an early held tap; JS time for the accessibility action |
| slam move | `blitz` | `matchStore.blitzArmed` and your hand size after the slam |
| clock agreement | offset | calibration at match start (AC-5) |
| your outcome | won | `slamWon.seat === 0` |
| your outcome | late (held move beat you) | `slamWindowClosed.winner === null` with `myClaimAt` set |
| your outcome | late (tap after close) | `lastTwin` and the AC-7 rule |
| reaction time | ms | `myClaimAt − store.slam.opensAt` |
| win moment | slammer seat, card | `slamWon` (`seat`, `card`) |
| win moment | skipped seats | `turnSkipped` events in the `slamWon` batch (AC-1) |
| held move | queued card or draw | `moveHeld` event for seat 0 and your own `view.heldMove` |
| held move dropped | when | `heldMoveRejected` for seat 0 |
| bot slam | notice, delay | `slamDelay`: `SKILLS[difficulty]`, `STYLES[personality]`, the seat stream |
| bot slam | when it applies | `opensAt + delay` on the bot queue |
| result line | slams | `matchOver` stats `slams` for seat 0 |
| breadcrumb | lag | the existing `stampToActive` lag for the slam stamp |
| budgets | 600, 300 ms | `src/match/budget.ts` |

### Key invariants

- A slam tap is stamped at touch down and sent only on a tap end; no other gesture sends one.
- A human claim is never stamped later than the touch down that made it (except the clamp to `closesAt − 1`), and never earlier than `opensAt + 150 ms`.
- No queued bot entry can crash the runner: stale `slam` and `turn` entries are dropped before `apply`.
- Every tick that leaves the turn in `awaitingSettle` is followed by a scheduled `settle`.
- With Slam-In off, no slam roll draws from any stream, so Classic and every arena suite without `slamIn` are move for move identical.
- The window cue depends only on public events; the loud form depends only on your own hand. Nothing on screen reveals another seat's twin or claim.
- `render/` and `ui/` never import `bots/` and never call `apply`; slams go through `runner.tapCard` and `runner.slam`.
- Bot and human reaction both count from `opensAt`.
- Replays stay exact: every slam, human or bot, is a recorded move with its `at`.

### Security model

No accounts, network or stored data. Fairness only: bots read only `view(state, seat)` (spec 0005), so a bot knows its own twin but never another seat's. Claims of other seats stay hidden in every view (spec 0002 AC-14). The breadcrumb holds match times and outcomes only.

### Configuration required

None. No env vars, keys or new packages.

### Critical test scenarios

- Happy path: seeded Blitz match, a bot plays a card whose twin you hold; the ring lights, the twin pulses, you tap; "SLAM!" with your time, the turn jumps to you, the seats in between flash "Skipped". Verifies **AC-6**, **AC-12**, **AC-13**, **AC-19**.
- Tie: two claims at the same `at`; the RNG picks, and replay picks the same. Verifies **AC-3**.
- Held move beaten: it's your turn, you play during the window, a Hard bot slams earlier; your card drops back with "Slammed!". Verifies **AC-3**, **AC-15**.
- Next seat twin: it's your turn and you tap your twin; it goes as a slam (+1 meter), not a play. Verifies **AC-6**.
- Close edge: touch down 100 ms before `closesAt` with a quick release; the slam counts. Touch down at `closesAt`; "Too slow" and nothing sent. Verifies **AC-7**, **AC-14**.
- Held move beats you: you hold the twin, the next bot's turn move is held at 400 ms, you tap at 600 ms; its move applies, your twin springs back with "Too slow". Verifies **AC-14**.
- Early tap clamp: tap the twin while the card lands; the claim is sent at `opensAt + 150`. Verifies **AC-6**.
- Stale bot entry: a bot's held turn move is dropped by your slam; its queued entry is dropped silently, and the match continues. Verifies **AC-8**.
- Settle after close: a slam wins at the close tick; the next turn starts after the 600 ms budget. Verifies **AC-7**.
- Slide guard: start a chain slide on the twin during a window; no slam is sent. Verifies **AC-5**, **AC-21**.
- Bots: with Slam-In off, bot moves are identical to before; with it on, the race targets hold. Verifies **AC-8**, **AC-11**.
- Arenas: the Blitz and balance suites pass with `slamIn` pinned on, tuning only slam dials. Verifies **AC-10**.
- Accessibility: the "Slam" action sends the same move as a tap; the announcement fires only when you hold the twin. Verifies **AC-16**.
- Classic: no ring, no slams, no "Slams" line. Verifies **AC-1**, **AC-17**.

## Build plan

Skateboard: the first slice makes slams real in the engine, the second makes them playable on your phone against bots that never slam, then bots learn to race, then the feel.

1. **Engine.** `slam.ts` (window, claims, resolution, held moves), `slamTwin`, `slammable`, the slot flip, `ENGINE_VERSION`, the rule tests, the random policy claims and the simulation suite. Confirm the golden Classic replay first. Satisfies **AC-1** to **AC-4**.
2. **Slam it, plain.** Touch down stamping on hand cards and the draw pile, clock calibration, `slamStampToActive` and the clamp, slam routing (twin tap, next seat, early tap, `blitz`), `settle` scheduling after ticks, the stale `turn` entry drop, late taps via `lastTwin`, `store.slam` and `store.held`, a plain ring and twin lift, plain text outcome labels, the held move queued look, the budgets, the accessibility "Slam" action and announcement, the "Slams" result line, and the breadcrumb. Bots have no slam roll yet. Satisfies **AC-5** to **AC-7**, **AC-15** to **AC-18**.
3. **Bots race.** The dials, `slamDelay`, the runner slam roll and queue kind, the arena mirror and parity match, the AC-11 race test, a measuring sweep of the arenas with `slamIn` pinned before any tuning, then tuning of slam dials only. Satisfies **AC-8** to **AC-11**.
4. **Feel.** The draining Skia ring and pulse, the SLAM! callout with reaction time, the snap and shockwave, "Skipped" flashes, the spring back and labels, Reduce Motion fades, screen reader lines, and the new tokens and strings in `tokens.ts` and `docs/DESIGN.md`. Satisfies **AC-12** to **AC-14**.
5. **Proof.** Component and runner tests for the scenarios above, `e2e/slam.yaml` on a development build, the iPhone perf run, the playtest at each difficulty, and an Impeccable critique of the cue and win moment (deferred, like spec 0004's, if no simulator is available). Satisfies **AC-19** to **AC-21**.

## Consequences

**Positive**:
- The signature twist joins Blitz with no new control to learn: the same tap, on a card that tells you it's time.
- Races are fair in both directions: humans are timed from the glass (with a 150 ms floor), bots from seeded dials tuned to stated targets that a test guards.
- Every outcome is a recorded move, so a disputed slam replays exactly from the Sentry breadcrumbs.
- The UI thread stamping also makes held turn taps fairer, closing spec 0004's follow up.

**Negative / tradeoffs**:
- The real phone check of the calibrated clock happens only at the playtest (an EAS development build; the local Mac can't build SDK 58), so a timing bug there surfaces late.
- A tap that starts in the last ~80 ms of a window can lose to its own length ("Too slow").
- Only one seat ever holds the twin, so there are no head to head slam races; the tension is your slam against the next player's move. The scope's "simultaneous slams" case exists only in engine tests.
- Your own slams race the next bot's existing think time (set per personality by spec 0005), which this feature does not tune; on average you will win most of them.
- The twin highlight makes the race purely about reaction; players who want a spotting challenge get none until a Settings toggle exists.
- The window ring appears after almost every play in Blitz; if playtests find it noisy, it is the first thing to quiet.
- The rolled bot (notice, then react) cannot express "save this twin for a chain"; bots always slam when they notice.
- The 0007 and 0008 arena suites now include slams, so their numbers shift and only slam dials may absorb it.

**Neutral**:
- `ENGINE_VERSION` changes; replays from before are marked old.
- `BotEntry`, the arena, `ResultSummary`, `matchStore` and the budget table gain slam fields.
- Spec 0002's rules are unchanged; this spec only adds `slamTwin` and fills `slammable`.

## Follow-up

- [ ] Record the calibrated clock offset seen on a real phone (AC-21) in this spec.
- [ ] #11 Shot Clock: the turn clock starts at the `settle` after a winning slam; check the ring and the clock never fight for the same spot.
- [ ] #12 Hot Potato Bomb: test that a winning slam by the holder passes the bomb (spec 0002 AC-24) and that a slam at a lit fuse reads clearly.
- [ ] #13 Sound, music & haptics: a slam sound and a strong haptic on your win, a light tick when your twin lights, and a thud on "Too slow" or "Slammed!".
- [ ] #14 Tutorial: teach the twin, the ring, and held moves losing to slams.
- [ ] #15 Settings: consider a twin highlight toggle and a longer slam window for assistive tech (a whole match ruleset change).
- [ ] Spec 0004 follow up "#10 Slam-In: move tap stamps to the UI thread" closes with step 2.
- [ ] Revisit bot slam choice (save a twin for a chain) only if playtests ask for it.
