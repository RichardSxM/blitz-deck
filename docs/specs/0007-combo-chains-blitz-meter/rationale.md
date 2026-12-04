# 0007. Combo chains and the Blitz Meter: rationale

## Context

Spec 0002 already wrote the rules for chains (AC-19) and the meter (AC-20) and left their twist slots unbuilt, so `createMatch` refuses any ruleset with them on. What was never decided is everything a player touches: how you pick several cards with one thumb on a fanned, overlapping hand whose cards keep a strip only 20 design units wide; how a match gets these twists at all, given Release 1 always starts `classic` and the `blitz` preset can't run until Slam-In, the clock and the bomb are built; where meters show on a table already carrying chips, piles, BLITZ! and callouts; and what a full meter means before #9 brings characters.

The forces: the hand already uses tap and an upward flick (spec 0004 AC-5), so any chain gesture must coexist with both. Per frame motion and gestures must run in worklets, and `render/` may not call the engine's read helpers directly (spec 0002, *Hints come through the runner*). Bots are scored candidates with arena tests that guard win rates and style fingerprints (spec 0005), and those Release 1 numbers must keep meaning something. Home must stay two taps from launch to a dealt match (spec 0006). The quality bar is high: the twist has to feel arcade, not fiddly.

## Options considered

### Option 1: Press and slide over a precomputed chain map, behind a mode chip (chosen)

Slide across the hand to collect cards; the runner publishes a small map of legal next cards so the UI thread extends the chain with no JS round trip. Home gets a Classic or Blitz chip; Blitz turns on every built twist.

**Pros**: one fluid gesture; most runs are one short swipe because the hand is sorted by color then number; no per card latency; Classic stays a fixed reference; later twists need no new UI.
**Cons**: slide order decides the top card; the pan must be tuned against the flick; the map duplicates the shape of `chainNext` (guarded by a walk test).

### Option 2: Long press, then slide

Same collection, but chain mode starts only after a hold of about 300 ms.

**Pros**: almost no accidental chains.
**Cons**: slower on every chain, and the hold reads as a menu gesture, not an arcade one.

### Option 3: Tap to build, flick or Play to send

Taps raise cards into a chain; a flick or a Play button sends it.

**Pros**: precise, easy to explain, accessible by default.
**Cons**: not one gesture (the scope's Done when), and a single tap would stop playing a card, changing Release 1's core control.

### Option 4: Chains always on, no mode

Every match becomes classic plus chains and meter.

**Pros**: no Home change.
**Cons**: Classic disappears, so Release 1's arena numbers lose their baseline, and later twists have no off switch.

## Rationale

The scope demands a chain "in one gesture", which rules out Option 3, and the arcade bar rules against Option 2's hold. Option 1 keeps tap and flick untouched, so nothing Release 1 players learned changes. The precomputed map is the key technical call: asking JS on every card crossing would let a fast thumb outrun the answer and miss cards, while the map is tiny (it holds only your hand's next links) and a walk test pins it to `chainNext`, so the engine stays the single judge.

The mode chip beats always on (Option 4) because Classic is the measured baseline behind spec 0005's win rates and fingerprints. Defining Blitz as "every built twist" through `builtTwists()` avoids the trap of the `blitz` preset, which would throw today, and means #10 to #12 never touch Home. Defaulting the route to `classic` when `mode` is missing keeps every existing test, deep link and Maestro flow valid, while Home always sends Blitz by default.

Holding the meter at full with no power keeps the engine exactly as spec 0002 wrote it and throws nothing away when #9 lands. A temporary Surge power would make the loop feel complete sooner, but it is UI and bot logic that #9 would replace.

### Calls made during design (with runner ups)

- **Chain map instead of a JS call per card.** Runner up: `runOnJS` to the runner on each crossing (simpler, but misses cards on fast slides).
- **Cancel by dropping 36 units below the center of the lowest hand row, not off the screen edge.** The hand sits near the bottom, so a line just under the front row's center always has room, and measuring from the lowest row (not the touch start) means sliding from the back row onto the front row, 40 units lower, never cancels (found by the cross check). Runner up: cancel below the hand's bottom edge (often no room above the home indicator).
- **Bot chains come from `chainNext`, not a copy of the rules.** One source of truth for runs and sets keeps bots and the engine from drifting apart. Runner up: bots enumerate runs and sets from card faces themselves (faster, but a second rulebook to keep in step).
- **Mode row above Rivals.** It is the biggest choice, so it reads first. Runner up: below Difficulty, next to Play (closer to the thumb, but buries the headline choice).
- **Set candidates by last card, not every ordering.** Up to 8 copies of one number make every ordering explode (8! orders); only the last card changes the outcome (top card and color), so one candidate per distinct last card and length covers every real choice. Runner up: all orderings capped at a count (arbitrary cuts, slower).
- **Chain score uses the last card's terms plus chain bonuses.** The last card is what the next seat faces, so color and awareness terms follow it; attack counts once per attack card, so double Skips score as double attacks. Runner up: average the cards' scores (hides the top card's effect).
- **Fingerprints for Volt and Nova only.** Pixel's whims already show in its color swap stat, and chain noise makes a Pixel chain stat flaky. Runner up: a Pixel chain length variance stat.
- **`ENGINE_VERSION` bump.** Replays must say which rules ran. Runner up: no bump, since Classic is unchanged (but Blitz replays would then look like old ones).
- **Feedback runs inside the flight budget.** The callouts and particles overlap the staggered flight, so chains don't slow the game. Runner up: an extra 200 ms for 4 card chains (more drama, slower table).
