# 0013. Tutorial: rationale

Decision record for [index.md](index.md). `/develop` does not need this file.

## Context

Blitz Deck stacks four twists (chains with the meter and powers, Slam-In, the Shot Clock, the Hot Potato Bomb) on top of a classic match by color or number game. A new player who opens a Blitz match cold meets a draining ring, a burning bomb and slam windows of 1.2 s at once. The scope's done bar is a tutorial finished in under 3 minutes, replayable from settings, flowing straight into the first real match. The quality bar is the agency's flagship, so a tutorial that teaches by reading is below it.

The engine (spec 0002) is pure and seeded: `createMatch` shuffles the whole deck once from a u32 seed and deals round robin. Nothing can ask for a particular hand, so no seed reliably produces "you hold the twin of the card Nova is about to play" or "a Bomb lands on you". Real bots (spec 0005) choose by scored personalities and RNG, so their moves cannot be promised either. Twists that depend on timing (the slam window, the shot clock, the fuse, the BLITZ! window) all run on the runner's single active match clock, which today only stops for a full pause with its overlay.

Constraints: engine purity and import direction are enforced by lint; match state and moves stay plain JSON; per frame motion stays on the UI thread; every control needs a `testID`; screen reader users already get relaxed clocks in real matches (spec 0010 AC-7). Settings (#15) is not built yet. Four Maestro flows and the Home tests tap Play and expect a match. Development happens on Expo Go on an iPhone 11 until a dev build exists, so MMKV may not persist there.

## Options considered

### Option 1: Short scripted drills on the real table (chosen)

Five drills of about 30 s, each one or more scenes with an exact deal (a new engine `deal` option) and scripted bot moves, guided by a step director that dims the table, gates input to the taught action, and holds the clock while a line is read.

**Pros**:
- Every lesson is guaranteed to happen, on the real table and controls.
- Deterministic scenes are testable headless and replay exactly on retry.
- Fits all four twists plus the basics inside 3 minutes.

**Cons**:
- Hand authored deals and scripts that a rule change can break.
- Engine and runner gain small new surfaces (`deal`, `drill`, `hold`).

### Option 2: One guided match

A single continuous match on a stacked deck with a long script that walks through every lesson in sequence.

**Pros**:
- Feels like one real game with a beginning and an end.

**Cons**:
- One long script is fragile: a retry has to rewind deep into a match, and one bad beat breaks everything after it.
- Hard to keep under 3 minutes and impossible to replay one lesson.

### Option 3: Contextual hints in a real first match

A normal Easy match with pop up tips the first time each event happens.

**Pros**:
- Cheapest to build, no engine changes, teaches in real flow.

**Cons**:
- A twist may never appear (no bomb, no twin), so it cannot promise to teach everything.
- No control over timing: the slam tip would arrive after the 1.2 s window has closed.

### Option 4: Rules carousel, then play

Swipeable illustrated cards explaining each rule, then a real match.

**Pros**:
- Fast to build and easy to translate.

**Cons**:
- Players skim and forget; the timing twists cannot be felt from a picture.
- Falls well short of the product bar.

## Rationale

The forces that decide this are certainty and time. Four twists plus the basics in under 3 minutes leaves about 30 s per lesson, and a lesson only works if its situation actually happens; with a fully seeded shuffle and scored bots, only an exact deal plus scripted moves can promise that. Option 3 fails certainty outright, Option 4 fails the bar, and Option 2 gets certainty at the price of one fragile script that cannot be replayed in pieces, which the scope's replay requirement needs.

The chosen shape keeps the match code path honest. `deal` is a pure setup option that real matches never use, so golden replays and arenas are untouched. Scripted bots are a `Policy` like any other. `hold` reuses the pause clock, so freezing a slam window, a fuse or a BLITZ! window while Nova talks needs no second time base. The gate is a proxy runner, so the table cannot tell a drill from a match. Retry restarts a short scene from its deterministic setup rather than restoring snapshots, which spec 0001 rule 7 leaves for later.

The engineer chose spotlight and do it guidance, Nova as coach, clocks frozen until a lesson needs them, retries on timed failures, a first Play trigger with Skip counting as seen, resume at the drill, a drill list for replay, and an Easy 3 seat Blitz match after. Each of those reduces the chance a new player stalls or is punished while learning, which is the failure that kills onboarding funnels.

## Evidence: existing hooks the tutorial builds on

- Spec 0002's value sourcing row for `createMatch` already said "tests and the tutorial pass fixed seeds".
- Tutorial follow-ups waiting in specs 0007 (slide, cancel, chain hint), 0008 (firing, aiming, rival status), 0009 (twin, ring, held moves losing), 0010 (ring, 3 2 1, the drawn card's 3 s), 0011 (token, passing, digits, blast) and 0012 (reuse the Cue table). The drills cover the core of each; finer points (held moves losing to slams, the drawn card's 3 s, chain cancel, rival info long press) are left to play, to stay inside 3 minutes.
- `MatchScreen` already takes a `runner` prop, which is what makes the gated proxy a drop in.
- Flows that tap Play: `home.yaml`, `match.yaml`, `chains.yaml`, `characters.yaml`. Flows that deep link to `/match` (`bomb`, `clock`, `powers`, `slam`, plus `match` and `chains`) are unaffected by the first run redirect.
