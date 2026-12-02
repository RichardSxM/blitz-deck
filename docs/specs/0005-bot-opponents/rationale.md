# 0005. Bot opponents: rationale

The decision record behind [index.md](index.md). Builds do not need this file.

## Context

Release 1 is solo play against bots, so the bots are the whole social side of the game. Today the opponent seats run spec 0004's starter bot: it plays a random legal card, misses BLITZ! 20% of the time, and waits 500 to 1200 ms. That keeps the table playable, but every rival plays the same way and there is no way to make the game easier or harder.

The scope asks for three things: bots that always move legally with human pacing, personalities that feel noticeably different, and at least one difficulty that beats a casual player sometimes. #7 will offer difficulty in setup, and the twists (#8 chains, #9 powers, #10 slams) will each need bots that use them.

Forces:
- Engine purity (spec 0001 rule 1): bots import only the engine, with no timers or `Math.random()`, and the runner seeds a stream per seat (spec 0004).
- Every match must replay exactly from seed plus moves, and Sentry reports depend on that.
- The JS thread also runs the table, so a bot decision must be cheap (well under a frame).
- The dev machine is a 2015 Mac, so test suites must stay fast enough to run often.
- "Feels different" and "beats a casual player" are subjective, so they need measurable proxies plus a human check.

## Options considered

### Option 1: Scored candidates with style weights and skill dials (chosen)

List the legal moves, score each with personality weights plus difficulty awareness terms, play the best (or slip to a random one).

**Pros**: one engine for three styles. Tuning is data. Twists add candidates. Decisions are cheap and deterministic.
**Cons**: the weights need tuning against simulations, and a weight table is harder to read than "if X then Y".

### Option 2: Hand written rule lists per personality

Each bot has an ordered list of rules ("if I hold a +2, play it").

**Pros**: the simplest to read, and quick for three bots today.
**Cons**: three diverging code paths. Difficulty has to be woven into each. Every twist means editing three rule lists, and the styles drift apart in quality.

### Option 3: Sampling search for Hard (guess hidden hands, play out futures)

Hard samples plausible rival hands from the unseen cards and runs short simulations per move.

**Pros**: much stronger play, and an honest top difficulty.
**Cons**: hundreds of engine applies per decision on the JS thread, and determinism gets harder. Personality fades, because search plays "correctly". It is far stronger than a casual audience needs.

### Option 4: A learned policy (trained offline)

**Pros**: it could play in a very human way.
**Cons**: it needs training infrastructure and data, it is opaque to tune, and it can't be hand shaped into personalities. It is out of proportion for v1.

## Rationale

Option 1 is the only one where personality and difficulty stay independent, which is what you chose. Style is a weight row, and skill is a dial row, so any rival works at any level without code changes. It keeps the bots pure and deterministic, which the replay and Sentry design in 0004 relies on. It costs a few dozen score sums per decision, nothing on the JS thread.

Option 2 would ship a day sooner, but the twists in Release 2 would triple the work and let the bots drift. Option 3 targets a strength the scope doesn't ask for. A casual player beats random play, and the gap from random to a well weighted heuristic with awareness is enough to make Hard win most of the time. Searching would also flatten the personalities.

Memory (Hard tracking what rivals drew on) was weighed and left out. It needs per bot state in the runner session and a change to the Policy shape, while the view alone (hand counts, direction, stack, active color) already supports the awareness terms that make Hard beat casual play. If the playtest shows Hard is too easy, memory is the next lever.

The proof uses two layers. The arena suites keep tuning honest and repeatable, and they catch a change that quietly flattens a style. The iPhone playtest checks the part numbers can't, whether it feels like playing people. The starter bot stays as the casual stand in, because random legal play with occasional BLITZ! slips is a fair floor for "casual".
