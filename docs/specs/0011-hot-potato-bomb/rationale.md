# 0011. Hot Potato Bomb: rationale

## Context

Spec 0002 wrote the bomb's rule (AC-24) and left its slot unbuilt: a seeded 15 to 25 s fuse, passed by any play or winning slam by the holder, kept by draws and timeouts, 4 cards to the holder at the blast. What was never decided is everything a player touches, and how bots treat it. The scope's done line asks for three things: the timer and holder always obvious, passing by the engine's rules, and a big moment at the blast.

Forces that shaped it:

- **A crowded table.** The discard already carries the color ring and the slam ring; every chip carries the clock ring, the stack alert ring, a meter and status marks; the Shot Clock puts 3, 2, 1 just above your hand. A bomb readout has to find its own spot and never read as one of those.
- **Time is the holder's.** The fuse burns in active time, including every animation beat the runner waits for. Any beat around a pass spends the receiver's fuse, and `explodesAt` is set at the lighting play's `settle`.
- **The blast is not a turn event.** Spec 0002 has the blast change no turn, stage or deadline, so the runner never waits for it; it can land in the middle of anything, including your drag or an open picker.
- **Bots were left blind.** Spec 0008 gave bots no bomb terms and handed that to this feature. A rival that keeps a ticking bomb when it could pass it looks broken.
- **Accessibility.** A screen reader turn is 15 s (spec 0010); with a 15 to 25 s fuse a single turn can blow it, so the twist would be close to unplayable.
- **Feel on ordinary phones.** The blast must be big at 60 fps on a mid range phone, and a flash must stay safe for photosensitive players.

## Options considered

### Option 1: Token on the holder's chip, digits only at the end (chosen)

A small bomb token on the holder's chip with a burning fuse; digits appear at 5 s; your hand glows while you hold it; the token flies chip to chip on a pass.

**Pros**: the holder is read where players already look for whose turn it is; no new HUD zone; tension early, precision when it matters.
**Cons**: adds to a busy chip at 4 seats; your own chip is far from your thumb, so it needs a second cue (the glow).

### Option 2: Fixed center readout with a pointer to the holder

One bomb readout in a fixed spot (top center) naming or pointing at the holder.

**Pros**: the timer is always in the same place; nothing added to the chips.
**Cons**: the holder is read through a label or arrow, one step removed; a new HUD zone in the busiest band of the screen; the pass has no natural motion.

### Option 3: Token on the chip plus a center readout

Both of the above.

**Pros**: the most obvious of all.
**Cons**: two bomb visuals on every frame while lit; the most clutter; the two can disagree in the eye during a flight.

## Rationale

Option 1 wins on the crowded table force: it puts the bomb where whose turn it is already lives, so the holder needs no extra reading, and it adds no new HUD zone. Its weakness, your own chip being far from your thumb, is the same one spec 0010 met with the hand bar, and the heat glow covers it the same way without adding a second countdown near the clock's digits.

Digits only at 5 s keep the hot potato feel (loose early, sharp at the end) and land on the last moment a 6 s turn can still pass it. Free passes and a blast that runs beside play follow from the time force: any beat around a pass would spend the receiver's fuse, and making the blast wait for a `settle` would reopen a GA rule and the clock contract. Light awareness bot terms, gated by the awareness levels the difficulties already have, fix the blind bot problem with one small dial block that only the new bomb arena may tune. The doubled fuse for screen readers rides the relaxed clock's existing override path, so it is fixed per match and replayable.
