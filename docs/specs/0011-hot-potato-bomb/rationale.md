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

The build showed the passing terms alone could not move the AC-5 target far enough, because any play passes the bomb at every difficulty and most blasts leave the holder no play at all. The one place left for Hard to beat Easy was speed: a bot that could pass but thought past the blast. Hurrying at a low fuse goes after exactly that, keeps the raw target that a player would feel, and fixes a bot that looks blind on screen. Rolling the think delay first only while holding gives the low fuse term the real move time without disturbing any stream the earlier arenas were tuned on.

## AC-5 arena measurement

Measured 2026-12-05 on the build's bomb arena (1000 seeded 4 seat Blitz matches, two Easy and two Hard seats rotated by seed), with the `BOMB` starting values and before the hurry. A throwaway test wrapped each bot policy to log every decision taken while holding, and classed each blast by the holder's decisions in that hold (from its last `bombLit` or `bombPassed`).

| Blast class | Easy | Hard |
|---|---|---|
| No decision before the blast | 48 | 35 |
| No playable card at any decision | 140 | 192 |
| Had a playable card, chose draw or keep | 83 | 1 |
| Had a playable card, played it, but the move's `at` was at or after the blast | 97 | 78 |
| Other (played in time and still blew) | 23 | 28 |
| Total blasts | 391 | 334 |
| Bombs received | 2504 | 2498 |
| Blasts per bomb received | 0.156 | 0.134 (14% fewer) |

Read: the bomb terms work (declined passes fall from 83 to 1), but 68% of Hard's blasts are forced, and Hard is forced more often than Easy, likely from leaner hands. Reaching 20% needs about 22 fewer Hard blasts, and the 78 slow ones are the only bot controlled pool large enough. Counting only blasts where the holder had a choice gave Easy 0.081 and Hard 0.043 (47% fewer); that was the runner up target. "Other" was not broken down further (a stale queued move or a play that kept the turn are the likely causes).

## AC-5 bands, before and after the hurry

Measured 2026-12-05 by the build, with `bomb: true` pinned in every Blitz table and the `BOMB` starting values (`hurryThinkMs` 300, `lowFuseMs` 5000; no dial was tuned). "Before" is the same code with the hurry cap set to infinity, which reproduces the earlier 0.156 and 0.134 exactly. Seeds 1 to 1000 throughout.

| Band (spec) | Bound | Before the hurry | After the hurry |
|---|---|---|---|
| Volt leads `actionSetRate` at Normal (0007 AC-21) | ≥ 1.5× | 2.13× | 2.13× |
| Nova leads `numberChainShare` at Normal (0007 AC-21) | ≥ 1.2× | 1.39× | 1.39× |
| Mean chain cards, Hard against Easy (0007 AC-21) | Hard ≥ Easy | 2.223 vs 2.000 | 2.221 vs 2.000 |
| Character win share at Normal (0008 AC-22) | 0.20 to 0.30 each | Frostbyte 0.250, Ember 0.244, Glitch 0.242, Aegis 0.264 | Frostbyte 0.253, Ember 0.243, Glitch 0.247, Aegis 0.257 |
| Capped matches (0008 AC-22) | reported | 0 | 0 |
| Rejected moves, chain cap, bot slams (0007, 0009) and timeouts (0010) over 9000 Blitz and 1800 Powers matches | none rejected, slams > 0, no timeout | pass | pass |
| Blasts per bomb received, Easy and Hard (0011 AC-5) | Hard ≤ 0.80 × Easy | 0.156 and 0.134 (0.86) | 0.167 (422 of 2527) and 0.120 (301 of 2498) (0.72) |

Read: the hurry meets the target at its starting value, so no `BOMB` dial was tuned. The chain and character bands barely move. Easy's rate rose a little because a hurrying Hard seat changes the match timing around it.
