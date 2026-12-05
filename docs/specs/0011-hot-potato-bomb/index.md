# 0011. Hot Potato Bomb: a burning token on the holder's chip, digits in the last 5 seconds, a big blast at the holder

**Date**: 2026-12-05
**Status**: In Progress

## Summary

This spec builds the Hot Potato Bomb, the twist spec 0002 already wrote the rule for (AC-24): play a Bomb to light it on the next player, a seeded fuse of 15 to 25 seconds, any play or winning slam by the holder passes it on, and whoever holds it when it blows draws 4. On the table the lit bomb is a small token sitting on the holder's chip, with a fuse that burns down and shows big 5, 4, 3, 2, 1 digits only at the end; when you hold it, your hand glows hot. A pass flies the token to the new holder without slowing play, and the blast is a burst, flash and shake at the holder's chip with "BOOM! +4". Normal and Hard bots try to pass a bomb they hold, Hard bots aim it at whoever is close to winning, and screen reader players get a doubled fuse.

## Requirements

**User stories**:
- As a player, I want to see who holds the bomb and how long is left at a glance, so that the pressure is fun and the blast never feels random.
- As a player, I want an unmistakable sign when the bomb is on me, so that I can act to pass it.
- As a player, I want the blast to feel big, so that dodging it is a moment worth playing for.
- As a player, I want rivals to react to a bomb like a person would, so that they don't look blind to a ticking bomb.
- As a screen reader user, I want enough fuse to hear my hand and pass it, so that the twist is playable for me.

**Acceptance criteria**:

*Engine*
- **AC-1**: Slot built. `src/engine/rules/bomb.ts` implements spec 0002 AC-24 exactly. The rules are plain functions in `bomb.ts` (the `TwistSlot` entry stays a registry record with `built` flipped): `lightOrPass(ctx, from, hadBombCard)`, called from `classic.play` and `slam.winSlam` right after `beginTurn` returns; `timeBomb(ctx)`, called from `settle` in `apply.ts` where the comment marks it; and `blast(ctx)`, called at tick step 3. `lightOrPass` runs only if `phase === 'playing'` after `beginTurn` (so a play that goes out or hits the turn cap lights and passes nothing and draws no fuse), and reads the receiver as `s.current` after `beginTurn` has skipped any frozen seat. With `bomb` on and `state.bomb` null, a play that holds a Bomb card lights the bomb: it draws `fuseMs = fuseMinMs + randInt(fuseMaxMs − fuseMinMs + 1)` after any reshuffle `beginTurn` caused, sets `bomb = { holder: s.current, fuseMs, explodesAt: null }`, and appends `bombLit { holder, fuseMs }` as the last event of the batch (after `turnSkipped`, `penaltyStacked` and `turnStarted`). The `settle` that follows sets `explodesAt = settle.at + fuseMs`. With a bomb lit, any play or winning slam by the holder moves it to `s.current` and appends `bombPassed { from, to }` last; when `s.current` is the holder itself (a Skip in 2 seats, a frozen next seat), the bomb stays and no event is emitted. A Bomb card played while one is lit is a color keeping wild with no bomb effect (it still passes, as any play by the holder does). Draws, `keep`, taken penalties, timeouts and `firePower` keep it. Tick step 3 runs when `bomb.explodesAt === at`: emit `bombExploded { holder }`, add 1 to the holder's `stats.bombBlasts`, set `bomb` to null, then draw 4 for the holder with reason `bomb` (reshuffling and skipping as AC-8 of spec 0002 says, so fewer than 4 may arrive). Turn order, `current`, stage, `turn.deadline` and any pending penalty do not change. The draw runs through `drawCards`, so `handChanged` clears the holder's `calledBlitz` and any open BLITZ! window of theirs, exactly as every other draw does (a hand that gains cards is no longer on its last card); this is intended. A holder who goes out ends the match with no blast. `PlayerView.bomb` gains `fuseMs` (public, the fuse is meant to be visible). `createMatch` throws (setup error) when `fuseMinMs` or `fuseMaxMs` is not a positive integer or `fuseMinMs > fuseMaxMs`. The slot sets `built: true`, so Blitz gains the bomb and its 106 card deck on its own (spec 0007 AC-3) and Classic is unchanged. `ENGINE_VERSION` goes from 5 to 6; the golden Classic replay from spec 0007 AC-1 replays identically.
- **AC-2**: Rule tests. Scenario tests cover: lighting on the next seat with the fuse at `settle.at + fuseMs`; lighting through a Skip and through a Reverse (action cards steer it); a 2 seat Skip pass that keeps the bomb on the holder with no event; a chain by the holder passing it once; a lit while lit Bomb keeping `activeColor` and passing; draw, `keep`, taken stack, timeout (spec 0010 Follow-up) and `firePower` keeping it; a winning slam by the holder passing it (spec 0009 Follow-up) and a slam by a non holder not touching it; the blast drawing 4, counting `bombBlasts`, and leaving `current`, stage, deadline and penalty unchanged, in stage `choose`, `drawnDecision` and `awaitingSettle`; a blast with 2 cards left across both piles drawing 2; a blast and a turn deadline at the same `at` (blast first, then the timeout); a slam window close and a blast at the same `at` (the close first; a winning holder's slam passes it and the new holder takes the blast); a holder going out (no blast, `bomb` null at `matchOver`); a Bomb as the last card (match over, no RNG drawn); a lighting play whose `beginTurn` hits the turn cap (no light, no RNG); a lighting play onto a frozen next seat (the bomb lands on the seat after it); a lighting play whose `beginTurn` reshuffles (the reshuffle draws first, then the fuse); the event order (`bombLit` and `bombPassed` last in the batch); a blast on a holder at 1 card with an open BLITZ! window (the window and the call clear, no BLITZ! penalty); spec 0008 AC-25 (holder fires and keeps it, a frozen holder keeps it, a shielded holder still draws 4 and keeps the shield, Bomb never in `powerCards`); the `createMatch` setup error; and the bomb off leaving `bomb` null in every state. Each rejected move leaves state unchanged and draws no RNG.
- **AC-3**: Simulation. 1000 seeded matches at 2, 3 and 4 seats with every built twist on reach `phase: 'over'` with no rejected move and card conservation (106 cards) after every move. Across the run there is at least one blast, one pass by a winning slam, one lit while lit Bomb and one holder going out, and every seat's `stats.bombBlasts` equals its count of `bombExploded` events. The random policy needs no new roll. It stays inside the existing 10 second Jest budget (measure it in build step 1; if it does not fit, cut the count per seat size and note it here, as spec 0009 did).

*Bots*
- **AC-4**: Bomb terms. `src/bots/tuning.ts` gains one `BOMB` block shared by every personality (no per personality bomb style): `passBonus`, `lowFuseBonus`, `lowFuseMs` (5000), `lightToLow`, `passToLow`. With `view.bomb` non null and held by the bot, at awareness `next` (Normal) and `all` (Hard): every play and chain candidate adds `passBonus`, plus `lowFuseBonus` when `explodesAt − moveAt ≤ lowFuseMs`, where `moveAt` is the move's planned `at` (`view.now` plus the think delay the bot already rolled for this decision, passed into the scorer) so the term never reads stale time; an `explodesAt` still null counts as not low. Think order: `planTurn` in `src/bots/policy.ts`, the one helper both the runner and the arena call for a turn move, draws the think delay first and then decides only while the seat holds the bomb (`view.bomb.holder === view.seat`, at every difficulty, Easy included). Otherwise it decides first and draws the think delay right after, exactly as spec 0005 AC-10 says, so with no bomb on the seat every RNG stream, replay and arena number is unchanged. Hurry: one exported predicate in `policy.ts`, `hurries(v, skill)`, is true when `skill.awareness !== 'none'`, the seat holds the bomb, `explodesAt` is non null, and `explodesAt − view.now ≤ BOMB.lowFuseMs`. When it is true, `botThinkMs` (which reads the skill as `SKILLS[difficulty]`) returns `min(result, BOMB.hurryThinkMs)`, capping the final value after the single candidate factor and the per candidate extras (starting value 300, the fastest style's floor). The roll is still drawn, so the hurry changes no RNG count, and the capped value is the one `moveAt` uses. The hurry covers turn moves only, in both `choose` and `drawnDecision`; `slamDelay` and `lateCallDelay` are unchanged (spec 0009 tuned the slam race). Each stage is its own `planTurn` call, so a holder rolls and checks the hurry again at its `drawnDecision`, against that stage's `view.now`. Both drivers decide at the settle time `at`, where `state.now === at`, so `view.now + thinkMs` is the move's `at`. Easy never hurries. Normal hurries too; the arena asserts only Hard against Easy. A playable drawn card is always played, never kept. Easy keeps its normal keep rule. At awareness `all` only: a Bomb card play with no lit bomb adds `lightToLow` when its receiver's hand count is at or under `AWARENESS.lowHand`, and a play by the holder adds `passToLow` when its receiver's hand count is at or under `AWARENESS.lowHand`. The receiver is computed with the same seat after helper the awareness terms already use. Easy (`none`) adds nothing. With `view.bomb` null and no Bomb card in the candidate, every score is identical to today, so Classic and bomb off play are unchanged; a policy test asserts it. Bomb terms draw no RNG.
- **AC-5**: Bots hold. The spec 0007, 0008, 0009 and 0010 arena suites add `bomb: true` to their pinned twists and pass their bands with no change to any existing dial, with zero rejected moves. A new bomb arena (1000 seeded 4 seat Blitz matches, two Easy and two Hard seats, seats rotated by seed) asserts Hard bots suffer at least 20% fewer blasts per bomb received than Easy bots, where "bombs received" counts `bombLit` and `bombPassed` events naming that seat as holder, and blasts count `bombExploded` events. If 1000 matches do not fit the arena's time budget, cut the count and note it here. Only the `BOMB` dials (`hurryThinkMs` and `lowFuseMs` included) may be tuned to pass it; if the existing bands fail with the bomb pinned, stop and bring it back to `/architect`. Measured on 2026-12-05 before the hurry: Easy 0.156 (391 of 2504), Hard 0.134 (334 of 2498), 14% fewer. 227 of Hard's 334 blasts were forced (no playable card, or no decision before the blast), 78 came from a playable move planned after the blast, and 1 from a declined pass, so the passing terms alone cannot reach 20%; the hurry targets the 78 (Hard needs about 22 fewer blasts). The split is in [rationale.md](rationale.md#ac-5-arena-measurement). The seeds stay fixed at 1 to 1000. Tune `hurryThinkMs` first, then `lowFuseMs`, then the other `BOMB` dials. "Falls short" means Hard's rate divided by Easy's is above 0.80 on those seeds; then stop and bring it back to `/architect` with the new split, and do not lower the target in the build. Record a before and after table of the 0007 to 0010 bands here (not just pass or fail), since the hurry changes Normal and Hard pacing while they hold. The parity test asserts `at === view.now` at each bot decision, and its bomb seed includes a holder hurrying at a low fuse. The runner parity test (spec 0009 AC-10) runs one 4 seat Blitz match with the bomb on through both and compares the moves.

*Runner and fairness*
- **AC-6**: Beats and the blast in time. The budget table adds `bombLit: 500` (the "Bomb lit!" beat, spent before the fuse starts since `explodesAt` is set at that play's `settle`), `bombPassed: 0` and `bombExploded: 0`. A pass adds no beat of its own; the fuse still burns through the play's existing beats (`cardsPlayed` and `turnStarted`, about 0.6 s) before the receiver can act, and that is accepted (no minimum fuse at a pass, which would be a rule change). A blast tick publishes its batch and runs beside play. In `runTick`, the runner schedules a `settle` only when the tick moved the stage into `awaitingSettle` (the stage before the tick differs from the stage after), so a blast never schedules one, even when it lands in `awaitingSettle` with no settle timer armed (for example right after a pause). It never delays a queued bot move, and a blast that lands while a `settle` is already scheduled leaves that `settle` time unchanged. A runner test covers both cases. The 4 `cardDrawn` events (reason `bomb`) fly on the timeline's usual draw timing.
- **AC-7**: Blast mid action. A blast on you closes nothing: the color picker, aim mode, a slide or flick in progress, and an armed BLITZ! all stay as they were. The new cards join `view.hand`. In `src/render/table/Hand.tsx`, while a drag is active the hand keeps its current strip height, card size and positions (the new cards are not laid out yet, even if they would change `handRows`), and on the finger lifting it adds them at their sorted places and reflows, so the dragged card never jumps or resizes.
- **AC-8**: Relaxed fuse. When the session's `relaxedClock` is set (spec 0010 AC-7), `rulesFor` in `src/match/runner.ts` also adds `fuseMinMs: RELAXED_FUSE_MIN_MS` (30000) and `fuseMaxMs: RELAXED_FUSE_MAX_MS` (50000) to the overrides, so `state.rules` carries them and a replay reproduces them. Fixed for the match, like the clock. Classic and a match without a screen reader are unchanged.
- **AC-9**: Pause. Pausing freezes the fuse in active time: `explodesAt` is unchanged, the token and digits stop, no blast fires during the pause, and on resume the same fuse is left. A runner test pauses for 10 s at 4 s left and checks the blast lands exactly 4 s of active time after resume.

*On the table*
- **AC-10**: Token. Whenever `view.bomb` is non null, a bomb token sits on the holder's `PlayerChip` (rivals across the top, your chip bottom left): an outer view with testID `bomb-token-<seat>` wrapping an inner view with testID `bomb-token`. Its size is a new token `bomb.tokenSize`. It sits at the chip's top right corner, outside `CLOCK_RING_REACH`, clear of the stack alert ring and the frozen and shielded marks; a layout test computes those boxes from `layout.ts` and checks they never overlap, and that the token stays on screen, at 2, 3 and 4 seats. `PlayerChip` gains a `bomb` prop, independent of `statusOnChip` and `clock`. The token is the Bomb glyph from `src/render/cards/icons.ts` in `color.bomb`, with a fuse arc that burns from full to empty over `fuseMs`, its progress driven on the UI thread by `activeLeft` (`src/render/activeClock.ts`) against `explodesAt`; while `explodesAt` is null (the lighting beat) it shows full and still. On `bombLit` the token flies from the discard to the receiver, and on `bombPassed` from the old holder's chip to the new one, in about 350 ms beside play (Reanimated, UI thread), landing on the chip the view names. Its points come from `seatAnchor` and `chipCenter` in `layout.ts` (offset to the token corner) and the discard's existing anchor. Nothing is drawn at the discard while lit.
- **AC-11**: Fuse readout. With more than `BOMB_DIGITS_MS` (5000) left the token shows no number. At 5000 or less and above 0, big digits `max(1, ceil(left / 1000))` (5 to 1, testID `bomb-digits`) show on the token; at 0 (the blast tick still pending) the digits and the pulse hide, so 0 is never shown; and the token pulses once per second with the phase taken from `left % 1000`. The digits are stacked labels whose opacity a worklet drives (no React state per frame). They sit on the token, never by your hand, so they never meet the Shot Clock's 3, 2, 1. Reduce Motion drops the pulse and keeps the digits.
- **AC-12**: Your hold. While `view.bomb.holder === 0`, a heat glow (testID `bomb-heat`) in `color.bomb.glow` rises from the bottom edge of the hand zone behind your cards, inside the safe area. Its box is a new `BOMB_HEAT` constant in `layout.ts`, from the bottom of the hand zone up to `HAND_EDGE.y`, so it never reaches `CLOCK_BAR` (which sits above `HAND_EDGE`); the layout test checks it. Its pulse period shortens as the fuse burns, from 1200 ms at full to 300 ms at 1 s left, from the same `activeLeft` source. Reduce Motion replaces the pulse with a steady glow whose opacity rises as the fuse burns, so the cue never relies on motion alone. It hides the frame the bomb leaves you.
- **AC-13**: Lit and pass moments. `Callouts` gains `bombLit` ("Bomb lit!", danger tint) at the receiver, or "Bomb on you!" above your hand when it is you, and `bombOnYou` ("Bomb on you!") when a pass lands on you; a pass between rivals shows no callout (the flight is the cue). Screen readers hear politely through `announcePolitely`: "Bomb lit on you, {s} seconds" and "Bomb on you, {s} seconds" (with `s = round(fuseMs / 1000)` for a light, and for a pass `s = ceil(activeLeft(...) / 1000)` read when the batch publishes), "Bomb lit on {name}", "Bomb passed to {name}" when it leaves you, and "Bomb, 5 seconds" when your fuse crosses `BOMB_DIGITS_MS` (the worklet calls back through `scheduleOnRN` at the crossing). That warning is said at most once per hold: the match store keeps a `bombWarned` flag, cleared whenever the holder stops being you, and set by the warning. A hold that starts at 5 s or less sets it at once and skips the warning (the "Bomb on you" line already gave the seconds). A pause mid crossing changes nothing, since the crossing is in active time. A pass between two rivals is not announced. All strings live in `names.bomb`.
- **AC-14**: Blast. On `bombExploded`, at the holder's chip: a Skia burst within the perf tier's `particleBudget`, a shockwave ring, a white flash over the table of at most 120 ms at capped opacity (one flash per blast, so never more than 3 flashes a second), a table shake of about 250 ms only when the tier's `screenShake` is true, and a `boom` callout "BOOM! +{n}" in danger tint, where `n` counts that batch's `cardDrawn` events with reason `bomb`. The token goes with the burst, then the cards fly to the holder. Screen readers hear "Boom, you drew {n}" or "{name}'s bomb blew, drew {n}", which replaces the usual draw announcement for that batch. Reduce Motion drops the shake, the flash and the particle motion, and shows a static burst glyph that fades, plus the callout. All new values (token size, fuse stroke, heat glow, flash opacity and time, shake size, burst counts, `BOMB_DIGITS_MS`) are tokens in `src/ui/theme/tokens.ts` and `docs/DESIGN.md`, kept in step by the drift test.
- **AC-15**: Result. In Blitz the result panel adds a "Blasts" line (testID `result-blasts`) with your `matchOver` stat `bombBlasts`, only when above 0. `ResultSummary.blasts` is null in Classic and the line never renders there; the runner fills it beside `timeouts`.

*Proof*
- **AC-16**: Maestro flow. `e2e/bomb.yaml` opens a seeded 2 seat Blitz match by deep link (`blitzdeck-dev://match?seats=2&seed=<N>&mode=blitz`, `MATCH_URL` overridable as in `e2e/clock.yaml`; pick `N` at build time so a rival lights the bomb on you early). It waits for `bomb-token-0`, does nothing (timeouts keep the bomb), sees `bomb-digits`, then the "BOOM!" callout, and checks `bomb-token` is gone and your card count went up. It runs on an EAS development build.
- **AC-17**: Smoothness. On the iPhone 11 in `pnpm start:go:perf`, a 4 seat Blitz match with at least one light, two passes and one blast on you shows under 1% janky frames on `JankMonitor`.
- **AC-18**: Playtest. Two Blitz matches at each difficulty on a phone, plus one with VoiceOver on. Record here whether 15 to 25 s feels right, whether the holder and the digits read at a glance, whether the blast feels big but not tiring, whether bots' bomb play feels believable, and whether 30 to 50 s is enough with VoiceOver. A change to the fuse defaults is a ruleset change (engine version bump), made only from this playtest.

## Decision

**Chosen option**: Option 1: a burning token on the holder's chip, digits only in the last 5 seconds, a hand heat glow when it's you, free passes, and a big blast centered on the holder that runs beside play.

The engine rule is spec 0002's, unchanged except the public `fuseMs` in the view and the `createMatch` check; this spec makes it visible, readable at speed, and something bots play with intent.

**Implementation skills**:
- `reanimated-skia-performance` (`andreev-danila/skills`, `.agents/skills/reanimated-skia-performance/`): fuse arc and digits from the active clock, the token flight, the heat glow, jank checks. Use only what fits Reanimated 4.7, worklets 0.13 and Skia 2.14.
- `react-native-skia` (`tristanmanchester/agent-skills`, `.agents/skills/react-native-skia/`): the blast burst, shockwave and flash on the effects layer.
- `expo-animation` (`expo/skills`, `.agents/skills/expo-animation/`): the pulse, the shake, the callouts, Reduce Motion fallbacks.
- `game-ui-ux` (`gamedev-skills/awesome-gamedev-agent-skills`, `.agents/skills/game-ui-ux/`): event driven HUD, timer readability, flash safety and accessibility minimums.
- `expo-dev-client` (`expo/skills`, `.agents/skills/expo-dev-client/`): the EAS development build for the Maestro flow and the playtest.
- `impeccable` (`pbakaus/impeccable`, `.agents/skills/impeccable/`): critique of the token, the heat glow and the blast.

**Calls made in the design pass** (pick, why, runner up):
- `fuseMs` joins `PlayerView.bomb`, so the token knows the full span without the store remembering the `bombLit` event. Runner up: keep it in the store from the event (lost on any view rebuild, and a second source of truth).
- The receiver of a pass is the seat that takes the next turn even when that is the holder (2 seat Skip, frozen next seat), as spec 0002 wrote; no event fires then. Runner up: skip past the holder (a new rule for a rare case, and it breaks spec 0008's "freeze the holder" combo).
- One `BOMB` block for every personality, gated by the awareness level each difficulty already has. Runner up: per personality bomb weights (the "full strategy" option, deferred).
- A held bomb makes Normal and Hard bots always play a playable drawn card: keeping it while holding is never right. Runner up: a score term on keep (more tuning for the same result).
- The arena target is blasts per bomb received, Hard against Easy, because blasts per match also depend on how often a seat is handed the bomb. Runner up: win rate change (too noisy to show a bomb term).
- A holder rolls its think delay first, then decides, so the low fuse term reads the move's real planned time; with no bomb on the seat the order stays decide first. Runner up: think first on every turn (one rule, but it reshuffles every bot's stream and moves every existing arena number and band for no gain). Also rejected: keep decide first and cap a holder's think at a share of the fuse left (no reordering, but the low fuse term would read stale time again).
- Normal and Hard hurry when holding a low fuse (`BOMB.hurryThinkMs`), keeping the 20% target on the raw rate. Measured: Hard declined only 1 pass, while 78 of its blasts came from a playable move that a normal 1 to 2 s think landed after the blast, which also looks blind on screen. Runner up: count only blasts where the holder had a playable card (passes today at 47% fewer, but leaves the slow bot blasts in play); lowering the raw target to 10% (guards only the direction) was the weakest.
- Digits at 5 s, not the clock's 3 s: a pass needs your turn to come round and settle (about 0.6 s) and then a play, so 3 s is often too late to act on. Runner up: 3 s to match the clock.
- A blast clears a BLITZ! call and window on the holder, as every draw does: one rule for every card gained. Runner up: a bomb exception (a special case the BLITZ! rule never needed).
- A pass gets no minimum fuse, so a bomb passed late can blow before the receiver acts. That is the hot potato. Runner up: a floor at each pass (a rule change to spec 0002).
- The heat glow pulse quickens with the fuse, so you feel the time without reading it. Runner up: a steady glow (misses the hot potato urgency).
- The blast's shake follows the perf tier's existing `screenShake` flag, and the burst follows its `particleBudget`, so low tier phones stay smooth. Runner up: a separate bomb setting (one more knob for the same job).
- Haptics and sound wait for #13, which owns them. This spec lists the moments for it (Follow-up).
- No Sentry breadcrumb for blasts: a blast's time is fixed in the move log at lighting, so there is no stall question to measure. Runner up: a breadcrumb like the clock's (data with no question behind it).

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

### Data model sketch (confirmed)

No new engine state. The bomb uses fields spec 0002 already defined; the view gains one field.

| Entity | Fields used or added | Notes |
|---|---|---|
| `MatchState.bomb` (engine, existing) | `holder: Seat`, `fuseMs: number`, `explodesAt: number \| null` | At most one; null with the twist off or no bomb lit; `explodesAt` null until the lighting play's `settle` |
| `PlayerView.bomb` (engine, changed) | `holder`, `explodesAt`, adds `fuseMs` | Public to every seat |
| `SeatStats` (engine, existing) | `bombBlasts: number` | Blasts suffered as holder |
| Events (engine, existing types) | `bombLit { holder, fuseMs }`, `bombPassed { from, to }`, `bombExploded { holder }` | A blast is followed in the same batch by up to 4 `cardDrawn` with reason `bomb` |
| `Ruleset` (engine, existing) | `twists.bomb`, `fuseMinMs` (15000), `fuseMaxMs` (25000) | Relaxed: 30000 and 50000 by override |
| `ResultSummary` (`src/stores/matchStore.ts`) | adds `blasts: number \| null` | Null in Classic |
| Constants (`src/match/budget.ts`) | `BUDGET.bombLit` 500, `bombPassed` 0, `bombExploded` 0, `BOMB_DIGITS_MS` 5000, `RELAXED_FUSE_MIN_MS` 30000, `RELAXED_FUSE_MAX_MS` 50000 | |
| Bot dials (`src/bots/tuning.ts`) | `BOMB { passBonus, lowFuseBonus, lowFuseMs, lightToLow, passToLow, hurryThinkMs }` | Starting values set at build (`hurryThinkMs` 300), tuned only in the bomb arena |
| Tokens (`src/ui/theme/tokens.ts` and `docs/DESIGN.md`) | token size, fuse stroke, heat glow, flash opacity and time, shake size, burst counts, `names.bomb` strings | The drift test keeps them in step |

### State transitions

- Bomb (spec 0002): `none → lit (Bomb played, explodesAt null) → burning (settle sets explodesAt) → passed (holder plays or wins a slam; still burning) → blown (tick at explodesAt) → none`, or `→ none` at `matchOver`.
- Token look: `hidden → full and still (lit beat) → burning (more than 5 s) → urgent (5 s or less: digits, pulse) → burst (blast) | gone (holder went out)`. A pass flies it and keeps its look. Pause freezes any burning look.
- Your heat glow: `off → on (holder becomes 0) → off (passed away, blown, or match over)`.

### API surface

| Function | Inputs | Outputs | Called by | Key errors |
|---|---|---|---|---|
| `lightOrPass(ctx, from, hadBombCard)` (`src/engine/rules/bomb.ts`) | context after `beginTurn`, the acting seat, whether the play held a Bomb | lights or passes to `s.current`; `bombLit` or `bombPassed` appended last | `classic.play` and `slam.winSlam`, right after `beginTurn`, only while `phase === 'playing'` | none |
| `timeBomb(ctx)` | settle context | sets `explodesAt` on a fresh light | `settle` in `apply.ts` | none |
| `blast(ctx)` | tick context | `bombExploded`, draws 4 through `drawCards`, stat | tick step 3 in `apply.ts` | none (runs only when `explodesAt === at`) |
| `runTick` (`src/match/runner.ts`, changed) | tick batch | schedules a `settle` only when the stage moved into `awaitingSettle` | deadline timer | none |
| `createMatch(setup)` (existing) | ruleset fuse bounds | state | runner, tests | throws on bad fuse bounds |
| `projectView` (existing, changed) | state, seat | `bomb` with `fuseMs` | runner | none |
| `rulesFor(setup)` (`src/match/runner.ts`, changed) | `relaxedClock` | relaxed fuse overrides | session start | none |
| `scorePlay` bomb terms (`src/bots/policy.ts`) | view, candidate, `moveAt` | score | bot policy | none |
| `planTurn(policy, think, view, rng)` (`src/bots/policy.ts`, new) | the seat's policy and think function | `{ intent, thinkMs }`, or null on a pass | runner and arena, for every bot turn move | none |
| `hurries(v, skill)` (`src/bots/policy.ts`, new) | view, skill dials | whether the holder hurries | `botThinkMs`, tests | none |
| `botThinkMs` (`src/bots/policy.ts`, changed) | bot, difficulty, view, rng | think delay, capped at `hurryThinkMs` for an aware holder at a low fuse | `planTurn` through the runner and the arena | none |
| `PlayerChip` `bomb` prop (new) | `{ explodesAt, fuseMs } \| null` | token on the chip | `Opponents`, your chip in `MatchScreen` | none |

### Value sourcing

| Action | Value produced or displayed | Source |
|---|---|---|
| light | receiver | the seat that takes the next turn after the play's effects (spec 0002 turn order math) |
| light | `fuseMs` | `rng` during the lighting play, in `[rules.fuseMinMs, rules.fuseMaxMs]` |
| settle | `explodesAt` | that `settle.at + fuseMs` |
| pass | new holder | the seat that takes the next turn after the holder's play or winning slam |
| blast | who draws, how many | `bomb.holder`; 4, fewer if both piles run short (spec 0002 AC-8) |
| token | which chip | `view.bomb.holder` |
| fuse arc, digits, heat pulse | time left, fraction | `activeLeft(MatchClock, uiNow, view.bomb.explodesAt)` over `view.bomb.fuseMs` |
| digits | which digit | `ceil(left / 1000)` when `left ≤ BOMB_DIGITS_MS` |
| token flight | from, to | the discard for `bombLit`, else `bombPassed.from`; `to` is the event's holder |
| "BOOM! +n", blast line | `n` | count of `cardDrawn` with reason `bomb` in the blast batch |
| spoken lines | rival names | `seatNames` in the store |
| spoken light seconds | `s` | `round(fuseMs / 1000)` from `bombLit` |
| bot low fuse | time left | `view.bomb.explodesAt − moveAt`, `moveAt` = `view.now` plus the bot's rolled (and, when hurrying, capped) think delay |
| bot think order | roll first or decide first | `view.bomb.holder === view.seat` in `planTurn`: think first while holding, else decide first |
| bot hurry | hurry or not | `hurries(v, SKILLS[difficulty])`: awareness not `none`, holding, `explodesAt` non null and `explodesAt − view.now ≤ BOMB.lowFuseMs`, checked at each stage's own `view.now` |
| bot hurried think | think delay | `min(botThinkMs result after all adjustments, BOMB.hurryThinkMs)`, turn moves only |
| spoken pass seconds | `s` | `ceil(activeLeft(MatchClock, now, explodesAt) / 1000)` when the batch publishes |
| 5 s warning once | said yet this hold | `bombWarned` in the match store, cleared when the holder stops being 0 |
| arena rate | bombs received, blasts | `bombLit` and `bombPassed` events naming the seat as holder; `bombExploded` events |
| bot receiver hand | count | `view.seats[receiver].handCount` |
| relaxed fuse | screen reader on | `relaxedClock` on the session setup (spec 0010 AC-7), into `state.rules` |
| result line | your blasts | `matchOver` stats `bombBlasts` for seat 0 |
| blast shake, particles | allowed | the perf tier's `screenShake` and `particleBudget` tokens |

### Key invariants

- At most one bomb is lit; the 106 card deck is conserved after every move.
- With the bomb off, `bomb` is null in every state, and Classic play, replays and arena numbers are unchanged.
- A blast never changes `current`, stage, `turn.deadline` or a pending penalty, and never waits for or delays a `settle`.
- Only a play or a winning slam by the holder moves the bomb; nothing else does.
- A pass adds no beat of its own (zero budget); only the lighting beat runs before the fuse starts. The fuse still burns through the play's own beats.
- Bomb RNG is drawn only by a lighting play still `playing` after `beginTurn`, after any reshuffle it caused.
- A bot rolls its think delay before its decision only while it holds the bomb; on every other turn the order is spec 0005's. The hurry caps a drawn roll and never adds or removes a draw. The runner and the arena both go through `planTurn`, so they stay move for move alike.
- The fuse arc, digits and heat glow read active time through `activeLeft`; React state never drives a frame of them.
- Bomb digits never show by your hand, and no bomb visual sits at the discard.
- A blast flashes at most once.

### Security model

Offline single player; no accounts, no network, no personal data. Online play (Deferred) will need the server to own the fuse draw and `explodesAt` (spec 0002 Consequences).

### Configuration required

None. No new environment variables or credentials.

### Critical test scenarios

- Happy path: a rival lights the bomb on you; the token lands on your chip, your hand glows, you play and it flies on with no fuse lost. Verifies **AC-1**, **AC-6**, **AC-10**, **AC-12**, **AC-13**.
- You hold through timeouts; digits 5 to 1, "Bomb, 5 seconds", the blast at your chip, "BOOM! +4", Blasts 1 on the result. Verifies **AC-1**, **AC-11**, **AC-14**, **AC-15**, **AC-16**.
- The blast lands while your color picker is open and you drag a card: nothing closes, the hand reflows after the lift. Verifies **AC-7**.
- The blast and a turn deadline at the same time: blast first, then the timeout; the blast and a slam close: the close first. Verifies **AC-1**, **AC-2**.
- Pause at 4 s left for 10 s: no blast in the pause, the blast 4 s after resume. Verifies **AC-9**.
- VoiceOver on: a 30 to 50 s fuse, the spoken light, pass and warning lines. Verifies **AC-8**, **AC-13**.
- Arenas with the bomb pinned: bands hold; Hard suffers at least 20% fewer blasts per bomb received than Easy. Verifies **AC-4**, **AC-5**.
- Classic: 104 cards, no token, no Blasts line, the golden replay identical. Verifies **AC-1**, **AC-15**.
- Reduce Motion and a low perf tier: no shake, flash or pulse; digits and the glow still read. Verifies **AC-11**, **AC-12**, **AC-14**.

## Build plan

Skateboard: the first slice makes the bomb real in the engine, the second proves bots play with it, the third makes it playable in its plainest form, then the feel, then the proof. Step 1 puts the bomb into Blitz with nothing on screen, so merge the branch only after step 3.

1. **Engine.** `bomb.ts` (light, pass, keep, tick step 3, the stat), the hooks in `apply.ts`, `fuseMs` in the view, the `createMatch` check, the slot flip, `ENGINE_VERSION` 6, the rule tests including spec 0008 AC-25, the simulation suite. Confirm the golden Classic replay first. Satisfies **AC-1** to **AC-3**.
2. **Bots.** The `BOMB` block and its terms in `policy.ts`, `planTurn` (think first only while holding) in the runner and the arena, the `hurries` predicate and the hurry cap in `botThinkMs` with a policy test (capped for Normal and Hard at a low fuse after the single candidate factor and extras, uncapped for Easy and above `lowFuseMs`, the same RNG count either way, slam and late call delays untouched), the band before and after table, the unchanged score test, `bomb: true` pinned in the 0007 to 0010 arena suites, the bomb arena and its target, the parity match. Tune only `BOMB`; if an existing band fails, stop and bring it back to `/architect`. Satisfies **AC-4**, **AC-5**.
3. **Play it, plain.** The budget entries and the blast beside play, the relaxed fuse, the pause test, the hand that holds its layout during a drag, a plain token with a static fuse arc and plain digits on the chip, a plain heat tint, the plain callouts and every spoken line, a plain blast (callout and token removal), the Blasts result line. Satisfies **AC-6** to **AC-10**, **AC-13**, **AC-15**, and the readable part of **AC-11**.
4. **Feel.** The burning fuse and spark, the token flight, the urgent pulse, the quickening heat glow, the blast burst, shockwave, flash and shake, Reduce Motion and perf tier behavior, the new tokens and strings in `tokens.ts` and `docs/DESIGN.md`. Satisfies **AC-11**, **AC-12**, **AC-14**.
5. **Proof.** Component and runner tests for the scenarios above, `e2e/bomb.yaml` on a development build, the iPhone perf run, the playtest (including VoiceOver), and an Impeccable critique of the token and blast (deferred, like spec 0010's, if no simulator is available). Satisfies **AC-16** to **AC-18**.

## Consequences

**Positive**:
- Blitz gets its last twist with no new control: the bomb sits on chips you already read for whose turn it is.
- A pass adds no beat and a blast stops nothing, so the bomb adds tension without slowing the game.
- Every blast is fixed in the move log at lighting, so any disputed blast replays exactly.
- Bots look aware of the bomb, and their old balance is guarded by the pinned arenas.

**Negative / tradeoffs**:
- The chip now carries a name, count, meter, status marks, the clock ring and possibly the token; at 4 seats that corner is tight, and the layout test is the guard.
- A bomb passed with under about a second left can blow before the receiver can act; that is accepted, not a bug.
- Your own token is bottom left, away from your thumb; the heat glow exists to cover that, which means two bomb cues on your hold.
- A blast running beside play can overlap a bot's play or a slam, so two big moments can land at once.
- Blitz now always has the bomb: the deck goes to 106 and Blitz arena and simulation numbers shift once.
- A screen reader player gets a slower bomb than everyone else, fixed for the match.
- Most bomb blasts are forced (no playable card), and Hard is forced more often than Easy (192 against 140 in 1000 seeds, from leaner hands), so the bomb terms can only ever win back a slice of the blasts.
- A hurrying bot plays faster than its style while the digits show, which nudges Normal and Hard pacing in Blitz; the pinned arenas guard it.
- Step 1 makes Blitz bomb live before it is visible, so the branch cannot merge mid build.

**Neutral**:
- `ENGINE_VERSION` changes; replays from before are marked old.
- `PlayerView`, `ResultSummary`, the budget table, bot tuning and the tokens gain bomb fields.
- Spec 0002's rules are unchanged; this spec adds the public `fuseMs` and the `createMatch` check.

## Follow-up

- [ ] #13 Sound, music & haptics: a fizzing fuse loop while lit, a tick each second in the last 5 s when you hold it, a heavy haptic and a boom on the blast, a light whoosh on a pass to you.
- [ ] #14 Tutorial: teach the token, passing by playing, the digits and the blast.
- [ ] Deferred: per personality bomb styles and Freeze the holder at a low fuse (the "full strategy" option), only if the AC-18 playtest says bots feel flat.
- [ ] Watch in the AC-18 playtest: a 2 seat Skip or a frozen rival keeping the bomb on its holder is the rule (spec 0002) but may feel odd; record the verdict here.
- [ ] Spec 0010 Follow-up "#12: a timeout keeps the bomb, and the fuse readout never collides with the chip ring", spec 0009 Follow-up "#12: a winning slam by the holder passes the bomb", and spec 0008 AC-25 and its Follow-up close with AC-2, AC-10 and AC-4.
- [ ] Record the AC-18 playtest verdict on 15 to 25 s and 30 to 50 s here.
