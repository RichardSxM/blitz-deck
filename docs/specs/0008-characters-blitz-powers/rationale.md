# 0008. Characters and Blitz Powers: rationale

## Context

Spec 0007 shipped chains and a Blitz Meter that fills and pulses but fires nothing. Spec 0002 already built the seam (`characterId` per seat, `firePower` as a free action that restarts the turn clock, `powerArmed`, the `NO_POWER` and `METER_NOT_FULL` errors) with one placeholder power, `test.surge`. Its follow up asked #9 for a power registry contract. Until a power fires, the meter is decoration, and spec 0007 expected playtest comments about it.

The scope sets the bar: you pick a character before a match, each power has a distinct effect and animation, bots pick and use characters, and no power wins a match on its own. The quality bar is the flagship one; the build approach is Skateboard.

The forces: the engine must stay pure and seeded, so every pick and power is deterministic and replayable. Classic and every spec 0005 and 0007 arena number must keep their meaning. Home must still fit 375 × 667 with one tap Play (spec 0006). Bots must stay one scored policy seam (spec 0005). There is no illustration art in the repo and the budget is free tools only. Powers must be readable at a glance on a phone at a 4 seat table, and usable by screen reader players.

## Options considered

### Option 1: Fixed roster, one power each, two step aim, engine registry (chosen)

Four characters, each a pair of rules (`powerId`) and looks (tokens). You tap the full meter, aim, and fire. Bots get a fire step. Balance is held by an arena win rate band.

**Pros**: one clear power per character makes rivals readable; small, testable registry; fits the existing seam and policy; looks swap later without touching rules.
**Cons**: four powers is a modest roster; two taps to fire; balance depends on bot skill with each power.

### Option 2: Bots are the characters

Volt, Nova and Pixel each get a fixed power, and you pick from the roster.

**Pros**: fewer concepts; personality and power reinforce each other.
**Cons**: power and rival are welded together, so a strong power is always the same rival; balance cannot separate power strength from personality strength; 4 seat tables need a fourth bot identity.

### Option 3: Loadouts (pick a character and choose its power from a set)

Characters are cosmetic; you equip one of several powers.

**Pros**: lots of choice; unlocks can add powers or characters separately.
**Cons**: rivals become unreadable (an emblem no longer tells you the power); far more balance surface; more UI on a screen that must fit 375 × 667.

### Option 4: One tap fire with automatic targeting

The full meter fires on tap; Freeze and Steal hit the best target by rule; Wildfire burns the best cards.

**Pros**: fastest; no aim UI; nothing for screen readers to aim.
**Cons**: takes the skill out of the power; a stray tap spends a full meter; "best" by rule is often not what the player meant.

## Rationale

Option 1 matches the scope's "pick a character, each power distinct" literally and keeps every seam the earlier specs built. Separating characters from bots (over Option 2) lets the balance arena rotate characters across every seat and personality, which is the only way to measure "no power wins on its own" independently of who holds it; personality still shows through favorites and fire weights. A one power roster (over Option 3) keeps the table readable from the emblem alone, which matters at phone size with three rivals.

The four powers were chosen for four different jobs, so the roster feels wide even at four: Freeze (attack, reuses the engine's skip), Wildfire (shed, but never your last card), Steal (meter denial, a counter to the other powers that makes rival pips matter), Shield (defense against stacks and powers). Each one is limited by a rule that stops it from winning by itself: Wildfire always leaves at least 2 cards (the cross check caught that "at least 1" let a burn plus the same turn's play go out), Steal caps below full, Freeze costs exactly one turn, Shield breaks on one bounce and never outlasts one round plus your next turn.

Two step aiming (over Option 4) keeps the skill in the power and protects a full meter from a stray tap on a pulsing control in the thumb zone. Resolving Random and bot picks in the runner from a seeded stream, the same pattern as the bot lineup, keeps matches replayable from the seed and params while the engine only ever sees concrete ids. A bot fire step ahead of `choose`, gated on `canFirePower`, adds no RNG draws when characters are null, so the earlier arena suites can pin characters off and stay byte for byte the same.
