# 0005. Bot opponents: scored personalities with difficulty dials

**Date**: 2026-12-02
**Status**: In Progress

## Summary

This spec replaces the starter bot with three named rivals: Volt (Aggro), Nova (Careful) and Pixel (Chaos). Each bot scores every legal move with its own style weights, so the three play in clearly different ways. A table difficulty (Easy, Normal, Hard) turns three skill dials: how often a bot slips into a random move, how often it forgets BLITZ!, and how much it watches its rivals. The bots stay pure functions of their own view, so every match still replays exactly from its seed. Jest proves the styles differ and the win rates fit each level, and you confirm the feel on the iPhone.

## Rationale

Reasoning, context and the options weighed: see [rationale.md](rationale.md).

## Requirements

**User stories**:
- As a player, I want rivals with distinct styles so that a match feels like playing people, not a shuffler.
- As a new player, I want Easy bots I can beat, and as a regular, Hard bots that beat me sometimes.
- As the developer of #7, #8, #9 and #10, I want one bot seam (moves are scored candidates) that chains, powers and slams add to without rewriting the bots.

**Acceptance criteria**:
- **AC-1**: Roster and lineup. The roster is Volt (`aggressive`, tag "Aggro"), Nova (`cautious`, tag "Careful") and Pixel (`chaotic`, tag "Chaos"). A match fills its opponent seats with `drawLineup`: a seeded shuffle of the three ids from the stream `deriveSeed(seed, LINEUP_STREAM)`, taking the first `seats − 1` for seats 1, 2, 3 in order. If `setup.lineup` is given it is used as is (duplicates allowed). `createMatchRunner` throws if a given lineup's length is not `seats − 1` or it names an unknown id. The runner resolves the lineup once, from the first session's seed, and keeps it in its own closure state. Restart and Rematch reuse that lineup and the difficulty and only draw a new seed. Seat 0 is always "You" with no tag.
- **AC-2**: Difficulty. One difficulty per table: `easy`, `normal` or `hard`. `/match?difficulty=easy|normal|hard` sets it, anything else or missing means `normal`. The pause overlay shows one line, for example "Hard · 4 players".
- **AC-3**: Style tags. Each opponent `PlayerChip` shows its tag under the name. Its accessibility label reads name, tag, count and turn, for example "Volt, Aggro, 5 cards, their turn".
- **AC-4**: Legal, pure and exact. `makeBotPolicy(botId, difficulty)` returns an engine `Policy`. It lives in `src/bots/`, imports only `src/engine/` and the TS standard library, and decides from `view(state, seat)` alone. On its own turn in `choose` or `drawnDecision` it always returns a legal move (never null). Over 1000 seeds × 3 difficulties × 2, 3 and 4 seats in the arena, no bot move is rejected. With the same seed, lineup, difficulty and human moves, bots make the same moves at the same `at`.
- **AC-5**: Volt (attack first). At Normal, outside a slip, Volt's best scored move is an attack (Skip, Flip (Reverse), +2 or Wild +4) whenever it holds a playable one, unless a Hard only term (Reverse redirect, Endgame) applies. It always answers a penalty stack it can answer, outside a slip. Its attack preference grows when the next seat holds 2 or fewer cards (at awareness `next` or `all`). Its Wild color is the color it holds most.
- **AC-6**: Nova (hoards defence). Nova prefers number cards. It holds +2 and Wild +4 back unless it is answering a stack or the next seat holds 2 or fewer cards (at awareness `next` or `all`, through the Nova hold lift term in *Tuning*). At Easy (awareness `none`) the hold never lifts. It holds plain Wilds until it is down to 2 cards. In a drawn decision with a playable action or Wild card it keeps the card with probability `keepDrawn`. Its Wild color is the color it holds most.
- **AC-7**: Pixel (whims and color swaps). Pixel adds seeded noise to every candidate's score, likes plays that change the active color and plays Wilds early. It sometimes draws while holding a playable card and sometimes keeps a playable drawn card. Its Wild color is random.
- **AC-8**: Skill dials. Each difficulty sets `slip` (the chance a decision ignores scoring and picks a uniform random legal candidate), `blitzMiss` (the chance a play from a 2 card hand is sent without `blitz: true`), `lateCall` (the chance an unarmed bot calls BLITZ! late) and `awareness` (`none`: no rival terms; `next`: the next seat's card count; `all`: every rival's count, Reverse redirect and endgame planning). Starting values are in *Tuning*. Base style weights never change with difficulty. Awareness terms do, so a bot's style is sharpest at Normal and Hard (for example, Easy Nova never lifts its hold).
- **AC-9**: Late BLITZ! call. In `afterSettle`, while `phase` is `playing` and before any early return, the runner looks at each bot seat whose window was opened by this settle (an entry in `blitzDeadlines` with `deadline === settle.at + rules.blitzCallMs`) and which has not called. For each, in seat order, it draws `lateCallDelay(difficulty, botRng[seat])`. This happens before any turn decision drawn at the same settle. On success it queues a `late` entry: `callBlitz` at `settle.at` + 500 to 1799 ms (active time, always inside the 2000 ms window). The call may land before the next settle, which the engine allows. Right before applying a `late` entry (after catch up and due ticks), the runner checks `legalPlays(view).canCallBlitz` and that the seat still has a window with `deadline > at`. If not, the entry is dropped silently. A `late` entry never throws and is never an error.
- **AC-10**: Pacing. A bot's think time starts from a whole number drawn in its personality's base range (Volt 450 to 900 ms, Nova 800 to 1500 ms, Pixel 300 to 1700 ms). With more than one candidate it adds 80 ms for each extra candidate (up to 5 extra). With exactly one candidate (a forced draw, taking a stack, or a drawn decision with only `keep`) it is the base × 0.6, rounded. It is always drawn, from the bot's stream, right after its decision, and counts candidates from the same list the decision used. The bounds are Volt 270 to 1300 ms, Nova 480 to 1900 ms and Pixel 180 to 2100 ms.
- **AC-11**: Win rates. In the arena, 4 seat tables over 2000 seeds per difficulty. Seat 0 is the casual stand in: `starterPolicy` with `starterThinkMs`, its own stream `deriveSeed(seed, 0)`, its own 20% BLITZ! miss, and no late calls. Seats 1 to 3 are `drawLineup(seed, 3)`, so each personality appears once. The first player comes from the match seed (no rotation needed). A tie for first counts as a loss for seat 0. The stand in's win share is at least 30% against Easy and 18 to 30% against Normal. Against Hard it is at most 26%, and at least 2 points below its share against Normal on the same seeds (Hard is judged relative to Normal, because the game's luck caps how far any memoryless bot can push the stand in: see *Hard goal* in rationale.md). One standard error at n = 2000 is about 1 point, and no extra tolerance is added. The seeds are fixed, so each share is exact and repeatable.
- **AC-12**: Style fingerprints. In the arena, 4 seat all bot tables at Normal over 1000 seeds. Seat i (1 to 3) takes `BOT_ROSTER[(i + seed) % 3]` and seat 0 takes `BOT_ROSTER[seed % 3]`, so each personality sits in every seat equally and one is doubled per match. For each personality, numerators and denominators are summed over all its seats and seeds before dividing. A zero denominator fails the test. Slipped moves count. Each personality leads its signature stat over both others by the margin given:
  - Volt: `attackPromptness`. Denominator: its `choose` stage decisions with no `penalty` where `playable` holds an attack. Numerator: those where it played an attack. At least 1.5× either of the others.
  - Nova: `lateWildShare`. Denominator: all its Wild and Wild +4 plays. Numerator: those made when `view.hand.length <= 2` before the play. At least 1.5× either of the others.
  - Pixel: `colorSwapRate`. Denominator: all its `play` moves. Numerator: those whose resulting color (the chosen color for a Wild, else the card's color) differs from `view.activeColor` before the move. At least 1.3× either of the others.
- **AC-13**: Playtest. You play at least 3 matches at each difficulty on the iPhone and confirm three things: Easy is winnable, Hard beats you sometimes, and you can tell the three rivals apart by how they play.
- **AC-14**: Errors and fairness. A bot move that `apply` rejects, or a bot policy that returns null on its own turn, goes down the existing match error path (spec 0004, AC-14). The Sentry report's `setup` now carries `difficulty` and `lineup`. Bots read only their own seat's view. The dev peek is unchanged (spec 0004, AC-15).
- **AC-15**: Starter bot. `starterPolicy` and `starterThinkMs` stay in `src/bots/starter.ts` as the casual stand in for tests. The runner no longer imports them.

## Decision

**Chosen option**: Option 1: scored candidates with style weights and skill dials.

Each bot builds the list of legal candidate moves from its view, scores each with its personality's weights (plus awareness terms set by difficulty), and plays the best one, unless a seeded slip roll makes it pick a random legal one. All numbers live in one tuning table that the arena tests guard.

## Feature design

### Data model sketch (confirmed)

All plain JSON in memory. Nothing is persisted.

| Entity | Fields | Lives in | Notes |
|---|---|---|---|
| `BotId` | `'volt' \| 'nova' \| 'pixel'` | `src/bots/types.ts` | |
| `Personality` | `'aggressive' \| 'cautious' \| 'chaotic'` | `src/bots/types.ts` | |
| `Difficulty` | `'easy' \| 'normal' \| 'hard'` | `src/bots/types.ts` | |
| `BotProfile` | `id: BotId`, `name: string`, `personality`, `tag: string` | `src/bots/roster.ts` (`BOT_ROSTER`, 3 rows) | Each id has exactly one personality, fixed |
| `StyleWeights` | `attack`, `number`, `wild`, `wildUntil`, `colorChange`, `shed`, `draw`, `answer`, `noise`, `keepDrawn`, `keepDrawnKinds: 'actions' \| 'any' \| 'none'`, `wildColor: 'mostHeld' \| 'random'`, `thinkMs: [min, max]` | `src/bots/tuning.ts` (`STYLES`, one per personality) | |
| `SkillDials` | `slip`, `blitzMiss`, `lateCall`, `awareness: 'none' \| 'next' \| 'all'` | `src/bots/tuning.ts` (`SKILLS`, one per difficulty) | |
| `MatchSetup` (extended) | adds `difficulty: Difficulty` (required) and `lineup?: BotId[]` (index 0 = seat 1) | `src/match/runner.ts` | The runner fills `lineup` at create, so `replay()` and Sentry carry it |
| `MatchSession` (extended) | `pendingBot: Move \| null` becomes `botQueue: { kind: 'turn' \| 'late'; move: Move }[]`, sorted by `at`, then `late` before `turn`, then seat. One `bot` timer for the head | runner | `rearmBot(s)` sets the timer to the head's `at` (or clears it) after every insert and pop. `fail` and the `over` branch of `publish` empty the queue. Pause and resume are unchanged, since targets are in active time |
| `MatchStoreState` (extended) | `seatNames: string[]` becomes `seatMeta: { name: string; tag: string \| null }[]`, adds `difficulty: Difficulty` | `src/stores/matchStore.ts` | `resultSummary` and `publish` (which read `prev.seatNames` today) take `seatMeta.map((m) => m.name)` |

`src/match/roster.ts` is deleted. The bot names move to `BOT_ROSTER`, and "You" stays in the runner as the seat 0 name.

### Tuning (starting values, in `src/bots/tuning.ts`)

The arena tests (AC-11, AC-12) are the judge. Change these numbers freely to pass them, and never change the tests to fit the numbers.

| Style weight | Volt | Nova | Pixel |
|---|---|---|---|
| `attack` (Skip, Flip, +2, Wild +4) | +3 | −2 | 0 |
| `number` | 0 | +1.5 | 0 |
| `wild` (plain Wild only) | 0 | −3 | +2 |
| `wildUntil` (hand size at or below which the `wild` weight flips to +1) | n/a | 2 | n/a |
| `colorChange` (resulting color ≠ `activeColor`) | 0 | −1 | +2 |
| `shed` (× other hand cards of the resulting color) | 0.3 | 0.3 | 0.3 |
| `draw` (draw while holding a playable card) | −5 | −3 | −1.5 |
| `answer` (answer a stack aimed at you) | +6 | +5 | +3 |
| `noise` (× `nextFloat` per candidate) | 0 | 0 | 3 |
| `keepDrawn` / `keepDrawnKinds` | 0 / none | 0.6 / actions | 0.25 / any |
| `wildColor` | mostHeld | mostHeld | random |
| `thinkMs` | 450 to 900 | 800 to 1500 | 300 to 1700 |

| Skill dial | Easy | Normal | Hard |
|---|---|---|---|
| `slip` | 0.35 | 0.12 | 0.02 |
| `blitzMiss` | 0.35 | 0.12 | 0.03 |
| `lateCall` | 0.30 | 0.60 | 0.95 |
| `awareness` | none | next | all |

**Card classes.** `attack` is Skip, Flip, +2 and Wild +4. `wild`, `wildUntil` and the Endgame term's "Wild" mean plain Wild only, except that Endgame also applies to Wild +4. Wild +4 scores `attack` and the color terms. Both kinds count as Wilds for `lateWildShare` (AC-12).

**Resulting color** (for `colorChange` and `shed`): a colored card's own color. For a Wild or Wild +4 under `mostHeld`, `mostHeldColor` of the rest of the hand, else `activeColor`. Under `random` (Pixel), a Wild always counts as a color change, and its `shed` term is 0. `shed` counts the other hand cards whose color equals the resulting color. Colorless cards are never counted.

**Penalty and drawn cases.** Under a penalty, the `draw` candidate means taking the stack and scores `−penalty.amount` instead of the `draw` weight. Every answer scores `answer` plus its other terms. A Pixel at Normal can, rarely, take a large stack rather than answer it (its `answer` +3 against noise up to 3). This is intended, as part of its chaos. `drawnDecision` is not scored at all (see *Decision procedure*).

**Awareness terms** (added to the style score). The "hit seat" for Skip, +2 and Wild +4 is `seatAfter(current, 1)` in the current direction.
- `next` and `all`:
  - *Attack bonus*: if the hit seat holds 2 or fewer cards, Skip, +2 and Wild +4 get +3 (+5 at 1 card). Flip gets no attack bonus, since it draws nobody.
  - *Nova hold lift* (Nova only, replacing the attack bonus for it): if the hit seat holds 2 cards, +2 and Wild +4 get +4, and at 1 card +6. This beats its number weight at exactly 2 cards.
- `all` only:
  - *Reverse redirect*: a Flip gets −4 when the seat it would hand the turn to (the previous seat) holds 2 or fewer cards, and +2 when the seat it turns away from (the next seat) holds 2 or fewer cards. If both hold, the two add up.
  - *Endgame*: with 3 or fewer cards, playing a Wild or Wild +4 while another candidate exists gets −3, so the Wild is kept for the last card.
  - *Shed points*: when any rival holds 2 or fewer cards, each candidate gets + its card's points ÷ 10.
- With 2 seats, a Flip acts as a Skip (spec 0002). It then gets the Skip attack bonus, and the redirect terms are off.

### Decision procedure and RNG order

A **candidate** is each card in `legalPlays(view).playable`, in hand order, then `draw` if `canDraw`, then `keep` if `canKeep`. In `choose`, under a penalty, `playable` holds only answers. In `drawnDecision` the candidates are `[play drawn, keep]` when `drawnCard` is not null, else `[keep]` alone. Each decision draws from the bot's own stream (`deriveSeed(seed, seat)`, unchanged from 0004) in this fixed order. Note that `randInt` always uses at least one draw, even `randInt(rng, 1)`, so the rules below say when it is skipped.

0. **One candidate**: play it. No slip roll, no noise and no pick. Go to step 4.
1. Slip roll: `nextFloat(rng) < slip`.
2. If it slipped: `randInt(rng, candidates.length)` picks the candidate.
   Otherwise, in `choose`:
   - Pixel only: one `nextFloat` per candidate, in candidate order, for noise (× `noise`).
   - Then take the highest score. Ties go to the first in candidate order, with no draw.
3. Otherwise, in `drawnDecision` (no scoring, no noise):
   - Volt always plays.
   - Nova, when the drawn card is an action or Wild: one `nextFloat < keepDrawn` decides keep. Otherwise it plays, with no draw.
   - Pixel, always: one `nextFloat < keepDrawn` decides keep.
4. If a Wild or Wild +4 is played, its color:
   - `mostHeld`: `mostHeldColor` of the rest of the hand, falling back to `randInt(rng, 4)` when the rest has no colored card.
   - `random`: `randInt(rng, 4)`.
5. A play from a 2 card hand: `blitz = nextFloat(rng) >= blitzMiss`.
6. The runner draws `botThinkMs` right after the decision: `base = min + randInt(rng, max − min + 1)`. With one candidate, `ms = Math.round(base × 0.6)`. Otherwise `ms = base + 80 × min(5, candidates − 1)`.
7. Late call (at a later settle, see AC-9): `nextFloat(rng) < lateCall`. On failure that is the only draw. On success a second draw, `500 + randInt(rng, 1300)`, gives the delay.

At one settle the late call draws (step 7) come before the turn decision draws (steps 1 to 6). This matters when the same bot acts again at once (2 seats, after a Skip or Flip). The turn move's `at` is the settle's real `at` from `runSettle` plus the think time, never the timer target.

**A stale turn move** is rare and legal, and it is not re-decided. If a bot plays to 1 card in a 2 seat game, gets the turn again, and its own window expires while it thinks (up to 2100 ms against a 2000 ms window), the tick draws 2 cards before its queued move lands. The queued card is still legal, but its `blitz` flag and Wild color were chosen for the smaller hand.

### API surface

| Function or module | Signature | Key inputs | Key outputs | Errors |
|---|---|---|---|---|
| `src/bots/roster.ts` | `BOT_ROSTER: readonly BotProfile[]`, `BOT_IDS`, `LINEUP_STREAM = 0x6c696e65` (a large constant, so it can never collide with a seat stream), `drawLineup(seed: number, opponents: 1 \| 2 \| 3): BotId[]` | match seed | seat 1..n bot ids | none (pure) |
| `src/bots/policy.ts` | `makeBotPolicy(id: BotId, difficulty: Difficulty): Policy` | view, rng | `MoveIntent` | none (always legal on its own turn, null otherwise) |
| `src/bots/policy.ts` | `botThinkMs(id: BotId, view: PlayerView, rng: RngState): number` | candidate count | an integer in the bot's bounds (AC-10) | none |
| `src/bots/policy.ts` | `lateCallDelay(difficulty: Difficulty, rng: RngState): number \| null` | rng | 500 to 1799, or null | none |
| `src/bots/arena.ts` | `playArena({ seed, seats, seatPolicies, think, lateCall, budgetMs? }): { state, moves, stats: SeatStyleStats[] }`, where `think: (seat, view, rng) => number` and `lateCall: (seat, rng) => number \| null` are per seat | one policy per seat | the result plus fingerprint counters | throws on a rejected `turn` move. Drops an invalid `late` move like the runner |
| `src/match/runner.ts` | `createMatchRunner(setup: MatchSetup, deps)` | `difficulty`, optional `lineup` | runner, store `seatMeta`, `difficulty` | existing AC-14 path |
| `src/match/params.ts` | `parseMatchParams({ seats, seed, difficulty })` | raw route params | `{ seats, seed?, difficulty }` | none (falls back to `normal`) |
| `src/match/useMatchRunner.ts` | `useMatchRunner(seats, difficulty, seed?)` | from the route | runner | none |
| `src/ui/PlayerChip.tsx` | adds `tag?: string` | from `seatMeta` | tag line plus label | none |
| `src/ui/match/PauseOverlay.tsx` | reads `difficulty` and `seatMeta.length` | store | "Hard · 4 players" | none |

`playArena` is a pure, engine only driver for tests (like `simulate`, but each seat gets its own policy, think time and late call). It must run the runner's algorithm, or its numbers would not carry over to the app. It is a loop over a min heap of pending `settle`, `tick` and queued bot moves. A move settles at `at + budgetMs` (default 400). At equal times the order is settle, then tick, then a seat move (`late` before `turn`, then by seat), matching the runner's catch up, ticks, move order. It uses the same stream order (late call draws, then decision, then think). One test plays a short scripted match through both the runner (fake clock) and `playArena` and checks that the moves are identical.

### Value sourcing

| Action | Value | Source |
|---|---|---|
| start | lineup | `setup.lineup` if given (validated), else `drawLineup(firstSeed, seats − 1)`. Resolved once and kept in the runner's closure. Each session's `setup` is `{ ...setup, difficulty, lineup }`, so `replay()` carries it |
| start | difficulty | `setup.difficulty`, from the `difficulty` route param (else `normal`) |
| start | `seatMeta` | seat 0: `{ name: 'You', tag: null }`. Seat i: `BOT_ROSTER` row of `lineup[i − 1]` |
| bot decision | move | `makeBotPolicy(lineup[seat − 1], difficulty)(view(state, seat), botRng[seat])` |
| bot decision | `at` | the real `settle.at` from `runSettle` that handed the decision + `botThinkMs(...)` |
| bot decision | candidate count | `legalPlays(view)` as defined in *Decision procedure* |
| bot decision | next seat, previous seat | `view.current`, `view.direction`, `view.seats.length` and the card's skip count (turn order math, spec 0002) |
| bot decision | rival card counts | `view.seats[i].handCount` |
| late call | which seats roll | bot seats with a `blitzDeadlines` entry where `deadline === settle.at + rules.blitzCallMs` and no call yet, in seat order |
| late call | whether and when | `lateCallDelay(difficulty, botRng[seat])` + that settle's `at` |
| late call | still valid at fire | checked inside the runner after catch up and due ticks, right before `apply`: `legalPlays(view(state, seat)).canCallBlitz` and the seat's window in `view.blitzDeadlines` with `deadline > at` |
| rematch, restart | lineup, difficulty | carried from the session's `setup`. Only the seed is new |
| pause overlay | level text | `difficulty`, capitalized, plus `seatMeta.length` players |
| Sentry report | difficulty, lineup | the session `setup` (already serialized as `setup`) |
| AC-11 stats | win share | arena `state.result`: seat 0 alone in place 1 (a tie counts as a loss) |
| AC-12 stats | fingerprint counters | arena `stats`, counted from each seat's view before its move and from the move itself, as defined in AC-12 |

### Key invariants

- Bots are pure: `src/bots/` imports only `src/engine/` and the TS standard library (ESLint enforces this). No timers, `Date.now()` or `Math.random()`.
- A bot never sees another seat's hand. The policy receives only `view(state, seat)`.
- Each decision consumes its stream in the documented order, so the same inputs give the same moves and `at`.
- The most a bot can think is 2100 ms, well under the 6000 ms shot clock that #11 adds.
- Personality comes only from the bot id, and skill only from the difficulty. Neither reads the other's table.
- `ui/` and `render/` never import `src/bots/`. They read names, tags and difficulty from the store.

### Security model

No accounts, network or personal data. The concern is fairness, as in 0004: bots act only on their own seat's view, and the dev peek stays dev only.

### Configuration required

None.

### Critical test scenarios

- Happy path: the runner, with Normal bots and a scripted human, plays a seeded 4 seat match to `over`. The store has `seatMeta` with three tags and `difficulty: 'normal'`. A rematch keeps both. Verifies **AC-1**, **AC-2**, **AC-14**.
- Legality: the arena runs 1000 seeds × 3 difficulties × 2, 3, 4 seats with no rejected move. Running twice gives identical moves. Verifies **AC-4**.
- Styles: unit cases on hand built views, for example:
  - Volt with a +2 and a 5 plays the +2 (Normal).
  - Nova with the same hand plays the 5. It plays the +2 when the next seat holds exactly 2 cards, and when it holds 1 card (Normal). At Easy it plays the 5 in both cases.
  - Nova keeps a drawn Skip when the roll is under 0.6.
  - Pixel picks a random Wild color.
  - Under `all`, a Flip with low hands on both sides scores the sum of both redirect terms, and gets no attack bonus.
  Verifies **AC-5**, **AC-6**, **AC-7**.
- Dials: with `slip: 1`, the move is uniform over candidates. With `blitzMiss: 1`, a 2 card play is never armed. Hard Volt at 3 cards with a Wild and a number plays the number. Verifies **AC-8**.
- RNG order: a single candidate move consumes no slip, noise or pick draw. `lateCallDelay` consumes exactly one draw on failure and two on success (checked with two seeds). Verifies **AC-4**, **AC-9**.
- Late call: an unarmed bot at 1 card with `lateCall` succeeding sends `callBlitz` inside its window, and no penalty follows. Pausing during the delay shifts the call in active time. If the window closes first (another seat's tick runs first, or the hand changes), the call is dropped with no error and the match keeps going. A `late` entry earlier than the queue head re-arms the timer. Verifies **AC-9**.
- Pacing: think times are integers within each bot's bounds, and one candidate moves take 60% of the base. Verifies **AC-10**.
- Parity: one short scripted match gives identical moves through the runner and `playArena`. Verifies **AC-4**, **AC-11**, **AC-12**.
- Stale move: a 2 seat arena match where a bot plays to 1 card with a Skip and its window expires while it thinks still completes with no rejected move. Verifies **AC-4**.
- Lineup: an explicit lineup of the wrong length or with an unknown id throws at create. Restart keeps the drawn lineup. Verifies **AC-1**.
- Win rates and fingerprints: the arena suites of AC-11 and AC-12. Verifies **AC-11**, **AC-12**.
- Failure: a bot policy stubbed to return an illegal move freezes the match, and the report's `setup` includes `difficulty` and `lineup`. Verifies **AC-14**.
- Chips and pause: an opponent chip shows its tag and the label reads "Volt, Aggro, …". The pause overlay reads "Normal · 4 players". Verifies **AC-2**, **AC-3**.

## Build plan

The build approach is Skateboard: a playable whole first, then proof and tuning. Task 3 puts real bots at the table on your iPhone, before the long arena suites run.

1. **Bot core, pure.** `types.ts`, `roster.ts` (`BOT_ROSTER`, `drawLineup`), `tuning.ts`, and `policy.ts` with candidates, scoring, awareness terms, the RNG order, `makeBotPolicy`, `botThinkMs` and `lateCallDelay`. Unit tests on hand built views. Update `src/bots/README.md`. Satisfies **AC-1**, **AC-4**, **AC-5**, **AC-6**, **AC-7**, **AC-8**, **AC-10**.
2. **Runner wiring.**
   - `MatchSetup.difficulty` and `lineup`, filled at create and carried through restart and rematch.
   - The policy and think time swap, and the `botQueue` with late calls.
   - The store's `seatMeta` and `difficulty`, with `resultSummary` and `publish` switched off `seatNames`.
   - Delete `src/match/roster.ts`, and keep the starter bot for tests only.
   - Update the runner Jest scenarios.
   Satisfies **AC-1**, **AC-2**, **AC-9**, **AC-10**, **AC-14**, **AC-15**.
3. **Route and UI.** The `difficulty` param in `parseMatchParams` and `useMatchRunner`, the chip tag and label, and the pause overlay line. Component tests. Run it on the iPhone with `/match?difficulty=hard`. Satisfies **AC-2**, **AC-3**.
4. **Arena and proof suites.** `arena.ts` with style counters and the runner parity test, then:
   - a first measuring sweep, before any tuning, that prints each win share and fingerprint ratio;
   - the legality and determinism sweep;
   - the win rate suite against the starter stand in;
   - the fingerprint suite.
   Tune `tuning.ts` from the measured numbers until they pass. The allowed moves, in order: for Easy, raise `slip` and `blitzMiss` up to 0.6. If Pixel's margin falls short, raise its `colorChange` to +3 and cut `noise` to 2 rather than loosening 1.3×. If Hard misses its relative goal, raise Hard's awareness terms or cut its `slip` and `blitzMiss` toward 0, and do not add memory. Record the final numbers in the spec's Follow-up. Satisfies **AC-4**, **AC-11**, **AC-12**, **AC-15**.
5. **Playtest.** Three or more matches per difficulty on the iPhone, recorded in `verify.md`. Satisfies **AC-13**.

## Consequences

**Positive**:
- Three rivals with visible, testable styles, built from one scoring engine instead of three code paths.
- Difficulty is three numbers and one awareness level, so tuning is a table edit guarded by tests.
- Bots stay pure and memoryless, so replays, Sentry reports and `simulate` keep working.
- #8 (chains), #9 (powers) and #10 (slams) add candidates and weights rather than new bots.

**Negative / tradeoffs**:
- No card memory, so Hard is capped at what one view shows. A strong human can read it over time. Memory would need a change to the Policy shape later.
- Hard is only a few points tougher than Normal against the random stand in (24.1% against 27.6% when tuned). The arena can't show a bigger gap, so the playtest (AC-13) carries the "Hard beats you sometimes" promise.
- The win rate targets compare against a random stand in, not real people. They guard tuning, but only the playtest (AC-13) shows how it feels to a human.
- Arena suites add roughly 9000 simulated matches to the Jest run. On the 2015 Mac they need their own timeout, and they may be the slowest suite.
- The runner's single bot timer becomes a small queue, which is more scheduling code to get right around pause and generation.
- `seatNames` becomes `seatMeta`, which touches the result summary and its tests.

**Neutral**:
- `src/match/roster.ts` moves into `src/bots/roster.ts`. #9 will extend `BotProfile` with a character.
- Bot think time does not change with difficulty. #10 owns slam reaction times per difficulty.

## Follow-up

- [x] Record the tuned values from build task 4 here. Only Pixel moved: `colorChange` +2 → +3 and `noise` 3 → 2 (the allowed move). Every skill dial kept its starting value. Measured at that tuning: the stand in wins 44.2% vs Easy, 27.6% vs Normal, 24.1% vs Hard; fingerprint leads Volt 1.57×, Nova 4.64×, Pixel 1.32×.
- [ ] If the playtest (AC-13) finds Hard too easy, card memory is the next lever (a Policy shape change, its own spec).
- [ ] #7 Home & setup: link to `/match?seats=…&difficulty=…`, and add no new runner surface.
- [ ] #8, #9, #10: add chain, power and slam candidates with per personality weights, and extend the fingerprints. #10 adds per difficulty reaction times.
- [ ] Spec 0004 Follow-up line "#6 Bot opponents" is closed by this spec once built.
