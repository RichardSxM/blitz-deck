# 0010. Shot Clock: rationale

## Context

Spec 0002 already settled the rule (AC-21): 6 s per turn from `settle`, a timeout draws 1 or takes the stack, a playable drawn card gets 3 s and is kept on timeout, and firing a power restarts the clock. The engine has a stub slot (`src/engine/rules/clock.ts`, `built: false`) and an empty tick step 4. What is open is everything a player sees and every place the clock meets features built since.

Forces:

- **Readability at speed.** Blitz already layers a color ring and a slam ring at the discard, a BLITZ! countdown, meter pips, character statuses and (soon) a bomb fuse. A clock that competes for the same spot, or reads by color alone, makes the table noisy and fails the colorblind rule in `docs/DESIGN.md`. The scope asks that the clock be always visible and grow more urgent near zero.
- **Fairness at zero.** Taps on hand cards and the draw pile are stamped on the UI thread (spec 0009), but the deadline timer and the tap delivery both run on the JS thread. A JS stall right at zero can let the timeout run before an in time tap arrives. Spec 0004 left this open. A timeout that feels stolen is worse than no clock.
- **Open choices at zero.** The color picker, aim mode (spec 0008 promised a timeout cancels it) and a slide to chain can all be in progress when time runs out.
- **Accessibility.** 6 s is enough to tap with sight, not enough to swipe through a hand with VoiceOver. The full adjustable clock is deferred, but the twist ships now.
- **Balance.** Five arena suites and the slam race targets were tuned without a clock. Bots must not start timing out, or every band moves.
- **Pause.** Active time already freezes on pause (spec 0001 rule 7); the visuals must follow it.

## Options considered

### Option 1: Ring on the active chip plus a hand bar, urgent in the last 3 s (chosen)

A ring drains around whoever's turn it is; on your turn a thin bar drains above your hand. At 3 s left both turn warn, thicken, pulse, and 3, 2, 1 digits show by your hand.

**Pros**: always shows whose time is running; sits on chips players already read for turn order; the bar puts your own clock where your eyes are; two cues beyond color.
**Cons**: two visuals on your turn; the chip ring on small rival chips is subtle until urgent.

### Option 2: Hand bar only, your turn only

A single draining bar above your hand, nothing on rival turns.

**Pros**: simplest build; nothing new on the chips.
**Cons**: the clock is not always visible as the scope asks; rival turns give no sense of pace.

### Option 3: One large ring at the table center

A big ring around both piles for whoever's turn it is.

**Pros**: impossible to miss.
**Cons**: stacks on the color ring, the slam ring and the bomb fuse in the busiest spot; does not say whose clock it is without another cue.

### Option 4: Ring on the active chip only

The chip ring alone, no hand bar.

**Pros**: one visual, consistent for every seat.
**Cons**: your chip is bottom left, outside the thumb and eye line on your turn, so your own countdown is easy to miss.

## Rationale

Option 1 is the only one that meets both scope asks (always visible, more urgent near zero) without adding to the discard, which spec 0009 reserved for the slam ring. Tying the clock to the chip makes it double as the turn marker, and the hand bar fixes Option 4's real weakness without a second idea to learn: it is the same clock in the same step. Urgency uses digits, pulse and stroke width so it survives Reduce Motion and colorblindness.

For fairness, the runner already applies a late tap before a deadline when the tap reaches JS first; the remaining gap is a timer callback that runs before the tap's task. A single yield when the timer fires late is the cheapest way to narrow that gap, and it lives in one place for every deadline. It is best effort (JS gives no ordering promise between the timer and queued work), which the cross check rightly flagged. A frame step cap (not counting stalled time) is the stronger guarantee, but it shifts slam windows, BLITZ! deadlines and the bomb fuse with it and touches the runner's clock everywhere; the breadcrumb tells us whether it is ever needed.

The relaxed clock is a match wide ruleset override because bots never come near 6 s: per seat clocks would be an engine change with no visible difference. Bots stay inside the clock by construction (longest think 2100 ms against a 3000 ms floor), guarded by a test, so no balance band needs retuning. Haptics wait for #13, which owns them along with the silent switch and their setting.
