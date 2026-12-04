# 0002. Rationale: pure seeded rules engine

## Context

Blitz Deck lives or dies on rules that feel fair at speed. Four of its five headline rules are timed (the BLITZ! call, Slam-In, the Shot Clock, the Hot Potato Bomb), and two involve players racing each other. Any doubt about who slammed first or why a timer fired breaks trust. The bug that worries most is one that only shows up in a real match and can't be replayed.

Spec 0001 already fixed the outer shape: a pure engine in `src/engine/` (no React, no timers, no `Date.now()`, no `Math.random()`), `apply(state, move) → { state, events }`, active match time stamps on every move, a seeded PRNG in state, plain JSON snapshots, and a runner in `src/match/` that owns real time and the presentation budget. This spec has to fill that shape with a complete rulebook and a state model that can hold five optional twists without becoming a tangle.

Forces:
- **Skateboard delivery.** Release 1 is the classic game with no twists. It must ship on this engine before the twists are built, and the twists must arrive without reshaping state.
- **GA rigor.** The engine is the one place where a mistake corrupts every match, so it carries property tests and full replay.
- **Bots and the UI share the rules.** #6 bots and #5 highlighting both need to know what's legal, and they must never disagree with `apply`.
- **Fairness through hidden information.** Bots must see only what a player could see.
- **Animations take time.** The next move's timer must not start while the previous card is still flying, yet animation timings belong to `src/match/`, not the engine.

## Options considered

### Option 1: Single pure reducer, flat state, explicit `settle` and `tick` moves (chosen)

One `apply` function routes each move through rule modules called in a fixed order. Every twist field lives directly in the state (null or 0 when off). The runner reports animation landings with `settle` and fires deadlines with `tick`, so time exists only in the move log.

**Pros**: every outcome is a function of seed plus moves; interactions between twists (a slammed Draw 2 on a stack while the bomb passes) are visible in one call order; headless simulation needs only an instant runner.
**Cons**: one extra move per animation; the runner contract (exact ticks, flush input before a tick) must be honored or matches feel wrong.

### Option 2: Event sourced engine

`apply` validates and emits events only; a separate fold turns events into state. The UI and state are built from the same event stream.

**Pros**: one path for truth and animation; natural audit trail.
**Cons**: two places to keep in sync (emit and fold); snapshots still need the folded state; the event log grows past what a snapshot needs, and 0001 already chose state snapshots over replaying logs because an OTA update can change rules.

### Option 3: Rule plugin pipeline

Each twist registers hooks (`beforePlay`, `afterPlay`, `onDeadline`) on a core turn engine and owns its own slice of state.

**Pros**: twists are isolated, so each Release 2 feature touches only its plugin.
**Cons**: the most important bugs are interactions (slam plus stack plus bomb), and hook order hides them across files; plugin state slices make conservation harder to check.

### Option 4: A turn based game framework (for example boardgame.io)

Use an existing library's phases, stages, turn order and moves.

**Pros**: turn and stage machinery for free; a multiplayer server story.
**Cons**: its time model doesn't fit active time deadlines and slam races; it pulls a dependency into the pure engine folder, against the purity rule; online play is deferred anyway.

## Rationale

Option 1 wins because fairness under time pressure is the product. Making `settle` and `tick` explicit moves is what lets a slam race, a held move and a bomb blast be replayed exactly, and it keeps animation timings in `src/match/` as 0001 requires (the engine computing settle times itself would make every animation tweak a rules change). A single reducer with rule modules in a fixed order gives most of Option 3's isolation, since each twist still has its own file, while keeping interactions in one visible sequence. Option 2's single stream is attractive, but 0001's snapshot choice removes its main benefit. Option 4 solves problems Blitz Deck doesn't have yet and breaks the purity rule.

Key rule choices, briefly:
- **1 to 9 numbers, no 0**: clean run and set math for chains and a deck that reads as its own.
- **Ranking by cards then hand points**: gives every seat a result for XP (#16) without multi round scoring.
- **Automatic BLITZ! penalty after a 2 second window** rather than a catch race: deterministic, no reflex race against bots, and it fits the arcade pace.
- **Held moves during the slam window**: the next player never waits 1.2 seconds of dead time, yet a faster slam still wins fairly by timestamp.
- **Bomb as cards with visible seeded fuses**: players get agency (when to light it, how to escape it) and the timer is always readable, as the scope asks.
- **Twists specced here, built in their own features**: the rulebook is designed as a whole so interactions are settled now, while Release 1 ships sooner.
- **Skipped seats capped at `seats − 1`** (added 2026-12-03, from the #8 review, minor 5): the first wording, "k Skips skip k seats", let a long Skip set wrap around the table. At 2 seats, 2 Skips skipped the player and handed the turn to the rival, and at 3 seats, 3 Skips did worse than 2. A bigger set must never be worse than a smaller one, and the callout must never name the player. Capping keeps "it may land back on you" and makes extra Skips harmless (they still shed cards). Options weighed: keeping the literal wrap (a trap that bots and players fall into blindly) and a cap of `seats − 2` so the turn always passes (it cancels a 2 seat Skip, which breaks the classic rule).
