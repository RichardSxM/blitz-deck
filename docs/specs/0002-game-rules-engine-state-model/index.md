# 0002. Pure seeded rules engine with a settle and deadline time contract

**Date**: 2026-12-02
**Status**: Accepted

## Summary

This spec is the Blitz Deck rulebook plus the design of the engine that enforces it. The engine is a pure TypeScript function that takes the match state and a move and returns the new state plus a list of events, so every match can be replayed exactly from its seed and moves. Time only enters through moves: the runner says when an animation has landed (`settle`) and when a deadline is reached (`tick`), so timers stay fair and testable. Feature #3 builds the classic game (Release 1) and the seams for every twist; each twist's rules are then built by its own Release 2 feature against this same spec.

## Rationale

Reasoning and options: see [rationale.md](rationale.md). Verification steps: see [verify.md](verify.md).

## Requirements

**User stories**:
- As a player, I want the rules applied the same way every time so that wins and losses feel fair.
- As a player, I want an illegal tap to be refused clearly so that I never end up in a broken match.
- As the developer of bots (#6), the match table (#5) and the twists (#8, #10, #11, #12), I want one pure engine with a stable move and event contract so that I can build against it without touching rules code.
- As the developer, I want to replay any reported match from its seed and move list so that rule bugs are reproducible.

**Acceptance criteria**, part 1: built by #3 (classic game, Release 1):

- **AC-1**: `createMatch(setup)` builds the deck from the card table (104 cards, or 106 with the bomb twist on), deals 7 cards to each of 2 to 4 seats, flips start cards until a number card shows (flipped non numbers go back into the draw pile with a seeded reshuffle), sets `activeColor` from it, and picks the first seat from the seeded RNG, in the fixed setup order under *Engine contract details*. The first turn starts at `now = 0` in `awaitingSettle` with `after: 'choose'`, so the deal animation is budgeted. The same setup and seed always give an identical state.
- **AC-2**: Card conservation. At every point every card id in the match deck sits in exactly one place: one hand, the draw pile or the discard pile.
- **AC-3**: Determinism. The same setup plus the same move list always produce deep equal states and identical event lists.
- **AC-4**: A single card play is legal when the card matches `activeColor`, or matches the top card's face (same number, or same action type), or is a wild, a Wild +4, or (bomb twist on) a Bomb. A wild and a Wild +4 must carry a chosen `color`. A Bomb carries no color and leaves `activeColor` unchanged.
- **AC-5**: Effects. Skip: the next seat loses its turn (k skipped seats move play `k + 1` seats on in the current direction, which may land back on the player). Skipped seats are capped at `seats − 1`: once every other seat is skipped the player plays again, extra Skips have no further effect, and the player is never skipped by their own play (2026-12-03). Reverse: direction flips (with 2 seats it acts as Skip and `direction` does not change). Draw 2: adds 2 to the penalty aimed at the next seat. Wild: sets the color. Wild +4: sets the color and adds 4 to the penalty. A seat facing a penalty loses its turn when it takes it.
- **AC-6**: Stacking. A seat facing a penalty may answer with a Draw 2 (only when the stack's top is a Draw 2) or a Wild +4 (on either); the stack then aims at the following seat. Otherwise its only legal move is `draw`, which takes the full stacked amount (card by card; if the piles run out it takes what exists) and ends its turn. A Bomb cannot be played while a penalty is pending (`MUST_ANSWER_PENALTY`).
- **AC-7**: Drawing. With no penalty pending, `draw` takes 1 card (allowed even when holding a playable card). If the drawn card is playable, the seat may play that card alone or `keep` it; otherwise the turn ends.
- **AC-8**: Empty draw pile. When a draw is needed and the pile is empty, the discard pile minus its top card is reshuffled with the seeded RNG into a new draw pile. If that is also empty, the draw is skipped and the turn ends.
- **AC-9**: BLITZ!. A seat that drops to 1 card is safe if its play (or slam) carried `blitz: true` or it sends `callBlitz` with `at` strictly before its window deadline (2000 ms after that play's `settle`). Otherwise, at the deadline it draws 2 (`blitzPenalty`). A `callBlitz` from a seat not holding exactly 1 card is rejected (`NOT_ONE_CARD`); a `blitz: true` flag on a play that does not leave exactly 1 card is ignored, not rejected. The window is cancelled if the seat's hand changes size first (any draw, penalty, blast or power). A `callBlitz` from a seat at 1 card with no open window (for example after a missed call penalty that drew nothing) is accepted and only sets `calledBlitz`; it is harmless, since the flag matters only inside a window.
- **AC-10**: Going out. A seat reaching 0 cards ends the match after its final card's effect applies (a pending penalty is drawn at once by its target, with no chance to stack). The result ranks the winner 1st and the rest by fewest cards, then lowest hand points (numbers at face value, colored actions 10, Wild, Wild +4 and Bomb 20); seats still tied share the best place, numbered like a sports table (1, 2, 2, 4).
- **AC-11**: Stall guard. When active match time reaches `matchCapMs` (30 minutes) or `turnCount` reaches `turnCap` (2000), the match ends and every seat is ranked by fewest cards, then lowest hand points.
- **AC-12**: Illegal moves. `apply` returns `{ ok: false, error, state }` with a typed error code (the list under *API surface*) and returns the input state object unchanged. It never throws for a player mistake.
- **AC-13**: Time contract. A move with `at` earlier than `state.now` is rejected (`STALE_TIME`), except a `slam` claim, which is checked against its window instead (AC-22). Every move except `tick` must have `at` strictly earlier than `nextDeadline(state)`, else it is rejected (`DEADLINE_PENDING`; the runner must send the `tick` first). A move while the turn is waiting for `settle` is rejected (`NOT_SETTLED`), except `callBlitz` and `tick`. A `tick` whose `at` is not exactly `nextDeadline(state)` is rejected (`BAD_TICK`). A `settle` stamped more than `maxSettleMs` (5000) after `now` is rejected (`SETTLE_TOO_LATE`), so a runner bug cannot stall clocks. Accepted moves set `now = max(now, at)`.
- **AC-14**: Hidden information. `view(state, seat)` returns the `PlayerView` listed under *API surface*. It never exposes another seat's cards (including their drawn card), the draw pile order, the RNG state, other seats' slam claims, or another seat's held move. The viewing seat sees its own claim and its own held move.
- **AC-15**: Headless simulation. `simulate(setup, policy)` drives a complete match to `phase: 'over'` with the instant runner described under *Engine contract details*. With the built in random legal policy, 1000 seeded classic matches all finish, within 10 seconds in Jest.
- **AC-16**: Rulesets. `resolveRules('classic' | 'blitz', overrides?)` returns a full `Ruleset`. `classic` has every twist off and `blitz` has every twist on. A move that needs a disabled twist is rejected with `TWIST_DISABLED` (for example `slam`, `firePower`, or a play of 2 or more cards with chains off).
- **AC-17**: Stats. Each seat's `stats` block is updated by `apply` and is included in the final `matchOver` event.
- **AC-18**: Hints agree with rules. Every card `legalPlays(view)` reports as playable is accepted by `apply` as a single card play, and every single card play `apply` accepts is reported by `legalPlays`. The same holds for `chainNext` and chain plays.

**Acceptance criteria**, part 2: twist rules specified here, built by the twist features:

- **AC-19** (#8 chains): With chains on, a play of 2 or more cards is legal when the first card is a legal single play and the cards form either a **run** (number cards, all the same color, consecutive, strictly up or strictly down, no wrap from 9 to 1) or a **set** (all the same number in any colors, or all the same colored action type in any colors). Wild, Wild +4 and Bomb are never part of a chain. The submitted order is kept and the last card becomes the top. Action sets apply once per card (k Skips skip k seats up to the AC-5 cap of `seats − 1`, k Reverses flip direction k times, k Draw 2s add 2k). With 2 seats a Reverse set counts toward the same cap, so a set of 2 or more gives the player one more turn, like a single card. A set of Draw 2s may answer a Draw 2 stack.
- **AC-20** (#8 meter): With the meter on, a chain adds `length − 1`, a winning slam adds 1, and answering a penalty stack adds 1, capped at `meterMax` (5). The meter fills whether or not the seat has a character. A seat with a full meter and a `characterId` may send `firePower` on its own turn while choosing: a free action that empties the meter, runs the power, and restarts the turn clock at the next `settle`. With `characterId` null, `firePower` is rejected (`NO_POWER`). The engine ships one test power (`test.surge`: the next seat draws 1) that every non null `characterId` runs until #9 adds real powers.
- **AC-21** (#11 shot clock): With the clock on, a turn's deadline is its `settle` plus `turnMs` (6000). On timeout the seat draws 1, or takes the pending penalty instead if one is aimed at it, and the turn ends. After a draw that turns up a playable card, the decision deadline is its `settle` plus `drawDecisionMs` (3000); on timeout the card is kept.
- **AC-22** (#10 slam window): With Slam-In on, the `settle` after a play whose top card is slammable (a number or colored action; never after a slam, a Wild, a Wild +4, a Bomb, or a play that ends the match) opens a window that closes `slamWindowMs` (1200) later. Hands are never checked, so whether a window opens reveals nothing. A claim is valid when `opensAt ≤ at < closesAt`, even if `at` is earlier than `now`. If a claim and a held move have the same `at`, the claim wins. A slammed Draw 2 on a pending stack adds 2 and the stack then aims at the seat after the slammer; the seat that faced it is skipped and draws nothing (the slammer gets the slam +1 meter, not the stack +1). Any seat except the one that played may claim once with the exact twin of the top card (same color and same face; never a wild, Wild +4 or Bomb). After a chain, only the last card can be slammed. At close, the valid claim with the earliest `at` wins (exact ties: seeded RNG). The winning slam counts as the slammer's turn: the card's effect applies, play continues from the slammer, and seats in between lose their turn. A slam cannot be slammed.
- **AC-23** (#10 held move): A move by the new current seat while a window is open is checked, stored as `heldMove`, and applied when the window closes, unless a valid slam claim has an earlier `at`; then it is dropped with a `heldMoveRejected` event (a dropped `firePower` leaves the meter full). A held move made earlier than every claim wins, and those claims are dropped. A held move is applied with its own `at` and is checked again at that point.
- **AC-24** (#12 bomb): With the bomb on, 2 Bomb cards are in the deck. Playing one with no bomb lit lights it on the seat that takes the next turn: the fuse (an integer from 15000 to 25000 ms) is drawn from the seeded RNG during that play and stored as `fuseMs`, and `explodesAt` is set to the play's `settle.at + fuseMs`. Any play or winning slam by the holder passes it to the seat that takes the next turn; draws and timeouts keep it. At `explodesAt` the holder draws 4, the bomb is removed, and turn order, stage, deadline and any pending penalty do not change. A Bomb played while one is lit is a color keeping wild with no bomb effect. A holder who goes out ends the match and the bomb never blows.

## Decision

**Chosen option**: Option 1: a single pure reducer over flat, plain JSON state, with explicit `settle` and `tick` moves as the only source of time.

`src/engine/` exports `createMatch`, `apply`, `view`, `nextDeadline`, `legalPlays`, `chainNext`, `resolveRules`, `cardOf`, `simulate` and `ENGINE_VERSION`. Rules for each twist live in their own module under `src/engine/rules/`, called in a fixed order by the one reducer.

**Settled by me during design** (each with its runner up):
- **PRNG: sfc32**, seeded by running the u32 match seed through splitmix32 to fill its 4 words. It has better statistical quality than mulberry32 for shuffles and costs nothing extra. Runner up: mulberry32 (one word of state, weaker). `deriveSeed(seed, seat)` gives each bot seat its own stream (0001), for #6 to use.
- **Shuffle: Fisher Yates** driven by the state's RNG. Runner up: sort by random keys (biased, slower).
- **Card ids** are fixed by the table under *Data model sketch*, so ids never change between rulesets. Runner up: ids assigned at deal time (they would break `cardOf` without the state).
- **Bomb receiver** is "the seat that takes the next turn" after Skip and Reverse are applied, so action cards steer the bomb. Runner up: the next seat by seat order (ignores the play's effect, which feels wrong).
- **A drawn playable card may only be played alone**, not as the start of a chain. That keeps the draw decision to one tap inside 3 seconds. Runner up: it may start a chain (stronger, slower).
- **Firing a power restarts the turn clock** at the next `settle`, so the power's animation never eats the player's time. Runner up: the clock keeps running (punishes using your power).
- **Deadlines that coincide** in one `tick` resolve in this order: slam window close, BLITZ! windows (seat order from the current seat), bomb blast, turn or draw decision timeout, match cap. This order is intended: at equal times it favors the player who acted. After each step the remaining deadlines are read again from the new state, so a step that clears one (a slam win or a held move moving the turn on clears the old turn deadline) means it is skipped.
- **Hints come through the runner.** The runner computes `view` and `legalPlays` for the human seat and publishes them in the match store. `ui/` and `render/` may import engine types and `cardOf` only, never `apply` (0001 rule 2).
- **`ENGINE_VERSION` is an integer**, starting at `1`, bumped whenever state shape or any rule outcome changes. It guards snapshots (0001).

## Engine contract details

Exact mechanics the acceptance criteria rely on. A builder should never have to guess these.

**What waits for `settle`.** Exactly these transitions put the turn into `awaitingSettle`: the deal (`createMatch`), any play, a winning slam, taking a penalty, a draw (playable or not), `keep`, a turn or draw decision timeout, and `firePower`. `settle` then sets, from its own `at`: the turn deadline (if the clock is on), the slam window times (if one is pending), BLITZ! window deadlines with `deadline: null`, and `bomb.explodesAt` if it is null. Side effects never wait for `settle` and never touch the turn clock: the BLITZ! penalty draw, a bomb blast, a power's effect on other seats, and a slam window closing without a winner. `settle` when nothing waits is rejected (`NOTHING_TO_SETTLE`).

**`nextDeadline(state)`** returns the earliest non null deadline among: `slamWindow.closesAt`, BLITZ! window deadlines, `bomb.explodesAt`, `turn.deadline`, and `matchCapMs`. So it is null only when `phase` is `'over'`. Deadlines still null (waiting for `settle`) are ignored.

**Setup order** (fixed, because it decides how the RNG is used): seed the RNG; build the deck in id order for the ruleset; shuffle once; deal `handSize` cards one at a time round robin starting at seat 0, each from the top of the draw pile; flip from the top until a number card shows; if any non numbers were flipped, put them back into the draw pile and shuffle it once; then draw the first seat as `randInt(seats)`.

**RNG use.** `randInt(n)` uses rejection sampling on the sfc32 output (no modulo bias). Fisher Yates runs from the last index down to 1, swapping index `i` with `randInt(i + 1)`. The RNG is used only at: setup (shuffle, start card reshuffle, first seat), each reshuffle of the discard pile, each bomb fuse, each exact slam tie, and inside a power that needs it. A rejected move never advances the RNG. The tests hold fixed golden vectors (the first outputs for a known seed, and a known shuffle), so an app update that changed the RNG would fail CI.

**Turn order math.** With `n` seats, the next seat is `(current + direction * (skipped + 1)) mod n` (wrapped positive), where `skipped` counts Skips played plus the seat that takes a penalty. Skips from one play are capped first: `skipped = min(skips, n − 1)`, and `turnSkipped` is emitted only for those capped seats, so it never names the player. With 2 seats each Reverse counts as a Skip and `direction` never changes; with 3 or more, k Reverses flip `direction` k times. The bomb's receiver and a penalty's target are both this next seat.

**Play validation order and errors.** Empty `cards` gives `BAD_CHAIN`. A card id repeated in `cards` gives `DUPLICATE_CARD`. A card not in hand gives `CARD_NOT_IN_HAND`. In `drawnDecision`, any play other than the drawn card alone gives `NOT_DRAWN_CARD`, checked here before any matching or color check, so the code always explains the real reason. More than 1 card with chains off gives `TWIST_DISABLED`. A first card that doesn't match gives `NO_MATCH`. A chain with a bad shape (not a run or set, or containing a wild or Bomb) gives `BAD_CHAIN`. A last card that is a Wild or Wild +4 without `color` gives `COLOR_REQUIRED`, and `color` on any other card gives `COLOR_NOT_ALLOWED`. Under a penalty, a play that doesn't answer it gives `MUST_ANSWER_PENALTY`.

**Instant runner (used by `simulate`).** It starts the clock at 0. Each step it either sends a `tick` (when `nextDeadline` is not later than `now + stepMs`) or asks the policy for the seat that may act (the current seat, or any seat that can call BLITZ! or claim a slam) and stamps that move at `now + stepMs`. `stepMs` defaults to 500. It sends `settle` straight after every move that waits for one, stamped at the same `at`. The policy returns a move without `at`; calling BLITZ! and arming `blitz: true` are policy choices. The random legal policy arms BLITZ! half the time, so missed calls get tested too.

**`PlayerView`** fields: `seat`, `now`, `phase`, `rules`, `hand` (own), `drawnCard` (own, else null), `calledBlitz` (own), `characterId` and `meter` (own), `seats[]` of `{ handCount, meter, powerArmed, calledBlitz, characterId }`, `topCard`, `activeColor`, `drawCount`, `discardCount`, `current`, `direction`, `turn` (stage and deadline), `penalty`, `slamWindow` (target, times, and only this seat's own claim), `heldMove` (only if it is this seat's), `blitzDeadlines`, `bomb` (holder, `explodesAt`), `result`.

## Rulebook

The authoritative rules. The acceptance criteria above are the testable form of these.

**Deck**: 104 cards, or 106 with the bomb twist on
- 4 colors, keys `a` `b` `c` `d` (#4 maps them to the neon palette).
- Numbers 1 to 9, two of each per color: 72 cards.
- Per color, two each of Skip, Reverse and Draw 2: 24 cards.
- 4 Wild, 4 Wild +4, 2 Bomb.
- Action codes in the engine are neutral (`skip`, `reverse`, `draw2`, `wild`, `wild4`, `bomb`). Display names and art come from #4.

**Setup**: 2 to 4 seats, 7 cards each. Flip start cards until a number card shows. The first seat is seeded random.

**Your turn**: play one legal card (or a chain, with chains on), or draw.
- Matching: same color as `activeColor`, or same face as the top card. Wild and Wild +4 play on anything and you pick the color. A Bomb plays on anything and the color stays.
- Wild +4 has no restriction on when it can be played.
- Draw: take 1. If it's playable you may play it at once (alone), or keep it. You may draw even when you could play.
- Penalties stack: Draw 2 on Draw 2, Wild +4 on either, never Draw 2 on a Wild +4. If you can't or won't stack, you draw the whole amount and lose your turn.

**BLITZ!**: when you drop to 1 card, call BLITZ! (arm it on the play, or tap within 2 seconds after it lands). Miss it and you draw 2.

**Winning**: the first to empty their hand wins, and the last card's effect still applies. Everyone else is ranked by fewest cards, then lowest hand points (numbers at face value, colored actions 10, wilds and Bomb 20), then a shared place.

**Safety net**: an empty pile is reshuffled from the discard pile (minus the top). If there is truly nothing to draw, the draw is skipped. A match that reaches 30 minutes of match time or 2000 turns ends and is ranked.

**Twist: Combo chains** (#8): play 2 or more cards in one turn as a run (same color, consecutive numbers, all up or all down, no 9 to 1 wrap) or a set (same number in any colors, or the same colored action type in any colors). The first card must be a legal play; you choose the order; the last card ends on top. Wilds and Bombs never chain. Action sets stack their effect.

**Twist: Blitz Meter** (#8, powers in #9): a chain fills `length − 1`, a winning slam fills 1, answering a stack fills 1. The meter holds 5. When it's full, your power is armed; fire it on your turn as a free action and the meter empties.

**Twist: Slam-In** (#10): after any play lands, everyone except the player who played it has 1.2 seconds to slam the exact twin (same color and face) of the top card. The earliest slam wins. It counts as the slammer's turn, so play jumps to them. Wilds and Bombs can't be slammed, and a slam can't be slammed. The next player may act during the window, but their move waits for the window and loses to an earlier slam.

**Twist: Shot Clock** (#11): 6 seconds per turn, starting when the previous play lands. On timeout you draw 1 (or take the stack aimed at you) and lose your turn. A playable drawn card gets its own 3 second decision; on timeout you keep it.

**Twist: Hot Potato Bomb** (#12): play a Bomb to light it on the next player, with a visible fuse of 15 to 25 seconds (seeded). Any play or slam by the holder passes it to the next player; drawing keeps it. When it blows, the holder draws 4. Only one bomb at a time; a Bomb played while one is lit is just a color keeping wild.

## Feature design

**Data model sketch** (plain JSON, no classes, Maps or functions):

`MatchState`
| Field | Type | Notes |
|---|---|---|
| `engineVersion` | number | `ENGINE_VERSION` at creation |
| `rules` | `Ruleset` | resolved preset plus overrides, fixed for the match |
| `seed` | u32 | the runner's seed, kept for replay |
| `rng` | `[u32, u32, u32, u32]` | sfc32 state, advanced only inside `apply` and `createMatch` |
| `now` | number (ms) | active match time of the last applied move, never decreases |
| `phase` | `'playing' \| 'over'` | |
| `seats` | `SeatState[]` (length 2 to 4) | index = seat number |
| `drawPile` | `CardId[]` | top is the last element |
| `discard` | `CardId[]` | top is the last element; never empty after setup |
| `activeColor` | `'a' \| 'b' \| 'c' \| 'd'` | the color to match |
| `current` | seat index | whose turn it is |
| `direction` | `1 \| -1` | |
| `turn` | `{ stage: 'awaitingSettle' \| 'choose' \| 'drawnDecision', after: 'choose' \| 'drawnDecision', drawnCard: CardId \| null, deadline: number \| null }` | `after` is the stage `settle` moves to; `deadline` is null when the shot clock is off |
| `penalty` | `{ amount: number } \| null` | the stack aimed at `current`; which cards may answer it comes from the discard top's face, never stored twice |
| `slamWindow` | `{ target: CardId, playedBy: seat, opensAt: number \| null, closesAt: number \| null, claims: { seat, card, at }[] } \| null` | `opensAt`/`closesAt` are null until `settle`; other seats' `claims` hidden from `view` |
| `heldMove` | `Move \| null` | the current seat's move queued during an open window |
| `blitzWindows` | `{ seat, deadline: number \| null }[]` | `deadline` set at `settle` |
| `bomb` | `{ holder: seat, fuseMs: number, explodesAt: number \| null } \| null` | `explodesAt` is null until the lighting play's `settle` |
| `turnCount` | number | turns started, for the stall guard |
| `result` | `{ seat, place, cardsLeft, handPoints }[] \| null` | set when `phase` becomes `'over'` |

`SeatState`: `hand: CardId[]` · `meter: number` (0 to `meterMax`) · `characterId: string | null` (set at setup, #9) · `calledBlitz: boolean` · `stats` (all numbers, starting at 0):
- `cardsPlayed`: cards moved from this hand to the discard by plays and slams.
- `chains`: plays of 2 or more cards. `longestChain`: the most cards in one play (1 if no chain).
- `slams`: winning slams.
- `stacksPassed`: times this seat answered a pending penalty with a card (including a slammed Draw 2).
- `bombBlasts`: blasts suffered as holder. `blitzMisses`: missed calls penalized. `timeouts`: turn timeouts (not draw decision timeouts). `powersFired`: accepted `firePower` moves.

`Ruleset`: `seats: 2 | 3 | 4` · `handSize: 7` · `twists: { chains, meter, slamIn, shotClock, bomb }` (booleans) · `turnMs: 6000` · `drawDecisionMs: 3000` · `slamWindowMs: 1200` · `blitzCallMs: 2000` · `blitzPenalty: 2` · `fuseMinMs: 15000` · `fuseMaxMs: 25000` · `meterMax: 5` · `matchCapMs: 1800000` · `turnCap: 2000` · `maxSettleMs: 5000`. Presets: `classic` (all twists false) and `blitz` (all true).

`Card` (a static table in code, never stored in state). `CardId` is a number:
| Ids | Cards | Formula |
|---|---|---|
| 0 to 71 | numbers | `color * 18 + (face − 1) * 2 + copy` (color 0 to 3 = `a` to `d`, face 1 to 9, copy 0 or 1) |
| 72 to 95 | colored actions | `72 + color * 6 + action * 2 + copy` (action 0 `skip`, 1 `reverse`, 2 `draw2`) |
| 96 to 99 | `wild` | color null |
| 100 to 103 | `wild4` | color null |
| 104 to 105 | `bomb` | color null; in the deck only with the bomb twist on |

`cardOf(id) → { color: 'a'|'b'|'c'|'d'|null, face: 1..9 | 'skip'|'reverse'|'draw2'|'wild'|'wild4'|'bomb', points }`.

Relationships: a match has 2 to 4 seats. Each `CardId` in the match deck is in exactly one hand, the draw pile or the discard pile. The bomb has at most one holder. `slamWindow.target` is always the discard top.

**State transitions**:
- Match: `playing → over` (a seat empties its hand, or the stall guard fires). No move except a rejected one is accepted once `over`.
- Turn stage: `awaitingSettle --settle--> turn.after`. From `choose`: a play, a winning slam, taking a penalty, a draw of an unplayable card, or a timeout moves to the next seat's `awaitingSettle` (with `after: 'choose'`). A draw of a playable card moves to `awaitingSettle` with `after: 'drawnDecision'` on the same seat. `firePower` moves to `awaitingSettle` with `after: 'choose'` on the same seat. From `drawnDecision`: playing the drawn card, `keep`, or a timeout moves to the next seat. `turnCount` increments each time a new seat's turn starts.
- Slam window: `none → pending (play applied) → open (settle) → resolved (tick at closesAt)`.
- BLITZ! window: `created (hand hits 1 without the flag) → timed (settle) → called | missed (tick) | cancelled (hand size changes)`.
- Bomb: `none → lit (Bomb played) → passed (holder plays or slams) → blown (tick) | none (match over)`.

**API surface** (pure functions in `src/engine/`, no auth since everything is local):
| Function | Key inputs | Key outputs | Key errors |
|---|---|---|---|
| `createMatch(setup)` | `seed: u32` (req), `rules: Ruleset` (req), `characters?: (string \| null)[]` | `{ state, events }` | throws only on an invalid setup (a programmer error, not a player mistake); this includes a ruleset that turns on a twist whose rules are not built yet (slot `built: false`) |
| `apply(state, move)` | `Move` (below) | `{ ok: true, state, events } \| { ok: false, error, state }` (on error, `state` is the input object, untouched) | the codes below |
| `view(state, seat)` | seat index | `PlayerView` (AC-14) | none |
| `nextDeadline(state)` | | `number \| null`: the earliest pending deadline | none |
| `legalPlays(view)` | `PlayerView` | `{ playable: CardId[], canDraw, canKeep, canCallBlitz, slammable: CardId \| null, canFirePower }` | none |
| `chainNext(view, chain)` | `CardId[]` so far | `CardId[]` that legally extend it | none |
| `resolveRules(preset, overrides?)` | `'classic' \| 'blitz'`, `Partial<Ruleset>` | `Ruleset` | none |
| `simulate(setup, policy, opts?)` | setup, `policy(view, rng) → Move` | `{ state, moves, events }` | throws if `apply` rejects a policy move (a test failure) |
| `deriveSeed(seed, seat)` | u32, seat | u32 | none |

`Move` (every move carries `at`, active match time in ms):
- `{ type: 'play', seat, cards: CardId[], color?: Color, blitz?: boolean }`
- `{ type: 'draw', seat }` · `{ type: 'keep', seat }` · `{ type: 'callBlitz', seat }`
- `{ type: 'slam', seat, card: CardId, blitz?: boolean }` · `{ type: 'firePower', seat, args?: JSON }` (only in stage `choose`)
- `{ type: 'settle' }` · `{ type: 'tick' }` (runner only)

Error codes: `MATCH_OVER`, `NOT_YOUR_TURN`, `NOT_SETTLED`, `STALE_TIME`, `DEADLINE_PENDING`, `BAD_TICK`, `NOTHING_TO_SETTLE`, `CARD_NOT_IN_HAND`, `DUPLICATE_CARD`, `NO_MATCH`, `COLOR_REQUIRED`, `COLOR_NOT_ALLOWED`, `MUST_ANSWER_PENALTY`, `BAD_CHAIN`, `NOT_DRAWN_CARD`, `NOTHING_TO_KEEP`, `NOT_ONE_CARD`, `ALREADY_CALLED`, `NO_SLAM_WINDOW`, `NOT_A_TWIN`, `ALREADY_CLAIMED`, `OWN_PLAY`, `MOVE_ALREADY_HELD`, `METER_NOT_FULL`, `NO_POWER`, `TWIST_DISABLED`, `SETTLE_TOO_LATE`.

Events (each `{ type, at, ...payload }`, in order): `matchCreated`, `dealt`, `startCardFlipped`, `turnStarted`, `cardsPlayed`, `colorChosen`, `turnSkipped`, `directionReversed`, `penaltyStacked`, `penaltyTaken`, `cardDrawn` (the card id only in the drawing seat's view), `drawSkipped`, `pileReshuffled`, `blitzCalled`, `blitzMissed`, `timeout`, `slamWindowOpened`, `slamWon`, `slamWindowClosed`, `moveHeld`, `heldMoveRejected`, `meterChanged`, `powerArmed`, `powerFired`, `bombLit`, `bombPassed`, `bombExploded`, `matchOver` (with `result` and every seat's `stats`). The runner filters events through the human seat's visibility before they reach `render/`.

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| `createMatch` | seed | the runner draws a u32 from `expo-crypto` at match start; tests and the tutorial pass fixed seeds |
| `createMatch` | seat count, preset, overrides | match setup (#7), passed through the runner |
| `createMatch` | `characterId` per seat | character pick (#9); null until then |
| `createMatch` | first seat, deal order, start card | derived from `rng` |
| any move | `at` for human moves | the gesture's own timestamp converted to active match time (0001, runner) |
| any move | `at` for bot moves | the runner's bot delay scheduling (#6) |
| `settle` | `at` | the runner's presentation budget table in `src/match/` (0001 rule 5, tuned in #5) |
| `tick` | `at` | `nextDeadline(state)` |
| turn clock | `turn.deadline` | `settle.at + turnMs` (or `+ drawDecisionMs`) |
| slam window | `opensAt`, `closesAt` | `settle.at`, `settle.at + slamWindowMs` |
| BLITZ! window | deadline | `settle.at + blitzCallMs` |
| bomb | `fuseMs` | drawn from `rng` during the lighting play, an integer in `[fuseMinMs, fuseMaxMs]` |
| bomb | `explodesAt` | the lighting play's `settle.at + fuseMs` |
| `simulate` | each move's `at` | the instant runner: `now + stepMs` (default 500) |
| penalty answer | which cards may answer | the discard top's face (`draw2` or `wild4`) |
| wild play | new `activeColor` | the play move's `color` |
| ranking | hand points | `cardOf(id).points` summed over the hand |
| stall guard | cap moment | `matchCapMs` (active time starts at 0 at `createMatch`) and `turnCap` |
| slam tie | winner | `rng` |

**Key invariants**:
- Card conservation (AC-2), and `discard` is never empty after setup.
- `now` never decreases; `apply` with an error returns the same state object and never advances `rng`.
- Only `apply` and `createMatch` advance `rng`, at the points listed under *RNG use*. `view`, `legalPlays`, `chainNext` and `nextDeadline` are read only.
- `penalty` is non null only while `current` faces it. `slamWindow`, `heldMove`, `bomb` are null when their twist is off.
- `0 ≤ meter ≤ meterMax`. `calledBlitz` is true only while the hand holds exactly 1 card.
- Exactly one `turn` at any time. `phase: 'over'` implies `result` is set, and no deadline is pending.
- Engine purity (AGENTS.md): `src/engine/` imports nothing outside itself and `src/bots/`; no timers, `Date.now()` or `Math.random()`.

**Security model**: No accounts, no network, no regulated data. The concern is fairness. Bots receive only `view(state, seat)` for their own seat. The UI receives only the human seat's `view` and filtered events through the runner and store. The full state is read only in `src/match/` (snapshots, Sentry breadcrumbs of seed plus moves) and in dev only screens. A tampered MMKV snapshot can only affect that player's own offline match, which is acceptable.

**Configuration required**: no environment variables or credentials. New dev dependencies for this feature: `jest-expo`, `jest`, `@types/jest` and `fast-check`, installed with `npx expo install`. `expo-crypto` arrives with the runner (#5), not here.

**Critical test scenarios**:
- Happy path: a seeded 4 seat classic match simulated to the end, with a valid ranking and card conservation after every move, verifies **AC-1**, **AC-2**, **AC-10**, **AC-15**.
- Determinism: replay a recorded move list from the same seed and get a deep equal state and events, verifies **AC-3**.
- Failure case: every error code produced by a crafted state, with the returned state the same object, verifies **AC-12**, **AC-13**.
- Penalty stack: Draw 2, Draw 2, Wild +4 aimed around a 3 seat table, then taken as 8 cards, verifies **AC-5**, **AC-6**.
- BLITZ!: armed on the play (safe), called at 1999 ms (safe), not called by 2000 ms (draws 2), hand grows before the deadline (cancelled), verifies **AC-9**.
- Fairness: for random states, `view` for each seat contains no other seat's card ids and no RNG or claim data, verifies **AC-14**.
- Hint agreement: property test over random states that `legalPlays` and `apply` accept the same single plays, verifies **AC-18**.
- Twist features add their own scenarios: slam tie broken by RNG, held move beaten by an earlier slam, bomb passing through a Skip, timeout under a stack (AC-19 to AC-24).

## Build plan

Skateboard: #3 delivers a complete, fully tested classic engine that Release 1 (#5, #6, #7) plays on, with every twist field and flag already in the state. Each twist is then grown in its own Release 2 feature, with the engine shippable at every step.

**Built by #3**
1. Install `jest-expo`, `jest`, `@types/jest` and `fast-check` with `npx expo install`; wire the Jest config and a `pnpm test` script, satisfies **AC-15**
2. Types (`MatchState`, `SeatState`, `Ruleset`, `Move`, `EngineEvent`, `PlayerView`, error codes), the card table with `cardOf`, presets with `resolveRules`, and `ENGINE_VERSION`, satisfies **AC-1**, **AC-16**
3. sfc32 with splitmix32 seeding, `randInt` by rejection sampling, Fisher Yates shuffle, `deriveSeed`, and golden vector tests, satisfies **AC-1**, **AC-3**
4. `createMatch`: build the deck for the ruleset, shuffle, deal, flip the start card, pick the first seat, satisfies **AC-1**, **AC-2**
5. `apply` skeleton: the time contract, `settle`, `tick` with the fixed deadline order, `nextDeadline`, error results, satisfies **AC-12**, **AC-13**
6. Single card plays, colors, Skip, Reverse, Draw 2, Wild, Wild +4, penalty stacking and taking, satisfies **AC-4**, **AC-5**, **AC-6**
7. `draw`, the drawn card decision, `keep`, reshuffle and skipped draws, satisfies **AC-7**, **AC-8**
8. BLITZ! flag, `callBlitz`, windows and the missed call penalty, satisfies **AC-9**
9. Going out, ranking with hand points, the stall guard, seat stats and `matchOver`, satisfies **AC-10**, **AC-11**, **AC-17**
10. `view`, `legalPlays`, `chainNext` (single cards only while chains are off), satisfies **AC-14**, **AC-18**
11. Twist seams: twist fields default to null, 0 or empty; `TWIST_DISABLED` for twist moves; `rules/` module slots for chains, meter, slam, clock and bomb, satisfies **AC-16**
12. `simulate` with the instant runner and a random legal policy; property suite (conservation, determinism, unchanged state on error, view leak check, hint agreement, termination over 1000 seeds), satisfies **AC-2**, **AC-3**, **AC-12**, **AC-14**, **AC-15**, **AC-18**

**Built later, against this spec, by the twist features** (each adds its rules module, flips its flag on in the `blitz` preset tests, and extends the property suite)
13. #8: chains and action sets, the meter, `firePower` with the `test.surge` power, satisfies **AC-19**, **AC-20**
14. #11: turn and draw decision deadlines and timeouts, satisfies **AC-21**
15. #10: slam window, claims, resolution and held moves, satisfies **AC-22**, **AC-23**
16. #12: Bomb cards, lighting, passing and blasts, satisfies **AC-24**

## Consequences

**Positive**:
- Release 1 gets a classic engine that is replayable, property tested and fair, without waiting for twist design.
- Every timed rule (BLITZ!, the clock, slams, the bomb) runs through one deadline mechanism, so a reported bug is reproducible from seed plus moves.
- The state already holds every twist field, so adding a twist never changes the snapshot shape (only `ENGINE_VERSION` when outcomes change).
- Bots (#6) and the UI share `legalPlays`, so a highlighted card is always a playable card.

**Negative / tradeoffs**:
- The runner carries real responsibility: it must send `settle` after each presentation budget, `tick` exactly at `nextDeadline`, and flush pending input before a tick. A runner bug looks like a rules bug. The instant runner in `simulate` is the reference implementation.
- The held move and slam race (AC-22, AC-23) is the most intricate rule; its timestamps depend on the gesture time conversion in 0001's follow up.
- Every animation needs a `settle`, so each play costs one extra move in the log.
- The 104 card layout with Skip, Reverse, Draw 2, Wild and Wild +4 is close to a well known commercial game. Mechanics are fine to share, but names, art, colors and trade dress must stay clearly original (#4, and a check in #19).
- With the shot clock off (classic), a human can sit on a turn until the 30 minute cap ends the match. That is acceptable offline.
- Until a twist feature ships, `createMatch` throws for any ruleset that turns it on (including the `blitz` preset). Match setup (#7) must offer only playable rulesets until #8, #10, #11 and #12 land.
- `settle` times come from the device, so they are trusted only up to `maxSettleMs`. Online play (Deferred) will need the server to stamp `settle` and every deadline.

**Neutral**:
- Twist ACs live in this spec, so #8, #10, #11 and #12 need no new spec for their rules, only for UI or feel questions.
- `matchOver` carries stats, so #16 (XP) and #17 (analytics) read one event.

## Follow-up

- [ ] #4 Design system: neon names and art for the six action codes and the four color keys, clearly original.
- [ ] #5 Match table: the presentation budget table that sets each `settle` time, the runner (`expo-crypto` seed, flushing input before ticks, filtering events per seat), and the BLITZ! button armed before a play.
- [ ] #6 Bot opponents: policies over `view` and `legalPlays`, using `deriveSeed` streams.
- [ ] #9 Characters & Blitz Powers: the power registry contract (`canFire`, `fire(state, seat, args, rng)`) and replacing `test.surge`.
- [ ] Scope: the twist features (#8, #10, #11, #12) should link this spec for their rules.
- [ ] #19 Store listing & legal: confirm the card names and art avoid any existing game's trademarks.
- [x] #8 Combo chains: cap skipped seats at `seats − 1` in `src/engine/rules/classic.ts` (AC-5, AC-19, turn order math, 2026-12-03). Add engine tests for 2 and 3 seats with a Skip set and a 2 seat Reverse set longer than the cap. Keep `ENGINE_VERSION` at 2, since version 2 has not shipped yet and this is still the #8 change. Classic play is unchanged (single cards never reach the cap), so the golden replay should not move.
- [ ] #7 Match setup: validate the numeric rules (`turnCap` of at least 2, non negative finite timers) before calling `createMatch`, or ask `/develop` to add that check in the engine (review 2026-12-02, minor 3). Consider exporting `unbuiltTwists` so setup can hide presets that can't run yet.
