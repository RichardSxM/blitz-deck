# 0009. Slam-In: rationale

## Context

Spec 0002 wrote the Slam-In rules and left the slot unbuilt: a window opens at the `settle` after any slammable play and closes 1.2 seconds later, every seat but the one that played may claim once with the exact twin, the earliest `at` wins, exact ties go to the seeded RNG, and the next seat's move during the window is held and loses to an earlier claim. Spec 0001 fixed the time model (active match time, moves carry `at`) and said human taps should be stamped from the gesture, not from when JS got to them. Spec 0004 shipped Release 1 with JS stamps and left the move to UI thread stamps to #10, noting that Gesture Handler 3.3 sends no native timestamp and that a worklet's clock must be proven to match the JS clock on a device. Spec 0005 promised that slams would add candidates or dials to the existing bots, and that #10 owns slam reaction times per difficulty.

The scope sets the bar: a slam window opens with clear feedback, you and the bots race fairly with reaction times tuned per difficulty, and simultaneous slams resolve the same way every time. The quality bar is the flagship one; the build approach is Skateboard.

The forces: a 1.2 second race is decided by tens of milliseconds, so input timing is the product. The hand already carries taps, slides to chain and flicks, so any slam input must not collide with them. Windows open whether or not anyone holds a twin (so their opening reveals nothing), which means a cue can fire many times a minute. Bots see every twin instantly in their view, so a human scanning a fanned hand starts behind. Classic and every earlier arena number must keep their meaning. The dev machine cannot build SDK 58 locally, so any device proof goes through an EAS development build. Screen reader players can't race at all on touch timing.

## Options considered

### Option 1: Tap the lit twin, UI thread stamp at touch down, rolled bots (chosen)

Your twin lifts and pulses the moment a window opens; tapping it sends a slam. The tap is stamped in a worklet at touch down and committed only if the touch ends as a tap. Bots roll a notice chance, then a reaction delay scaled by personality, from their seeded stream at the window opening.

**Pros**: no new control; the reaction is measured from the glass, so JS stalls never cost a race; slides and flicks can't slam by accident; bot fairness is a few readable dials with a test guarding the targets; replays stay exact.
**Cons**: the clock offset must be calibrated every match and checked on a real phone through an EAS build; a tap starting in the last ~80 ms of a window can lose to its own length; bots can't choose to hold a twin.

### Option 2: A SLAM button over the hand

A large button appears when you hold the twin; pressing it slams. Stamps on the UI thread as above.

**Pros**: the biggest possible target; no routing logic on hand taps; obvious for new players.
**Cons**: your eyes must jump from the pile to the button, costing reaction time in a race measured in tens of milliseconds; a second control for the same act clutters the thumb zone that already holds BLITZ! and the fire control.

### Option 3: Flick the twin to the pile

The physical gesture: throw your twin onto the pile.

**Pros**: the most arcade feeling; clearly intentional, so no accidental slams.
**Cons**: a flick takes longer than a tap to recognize, so humans lose races to bots by gesture length; collides with the existing flick and slide to chain gestures on the same cards.

### Option 4: Keep JS stamps, bots score slam as a candidate

The simplest build: no native stamping work, and slam joins the bots' scored candidates with personality weights.

**Pros**: least new machinery; bots can express "save this twin".
**Cons**: a busy JS thread or GC pause can make a fast slam lose, which spec 0001 rules out; slamming is nearly always the right call, so scoring adds tuning work with little visible effect.

## Rationale

Option 1 wins on the force that matters most: a race decided by milliseconds. Stamping at touch down on the UI thread measures the human exactly as the engine measures bots (by `at`), and committing on release keeps the hand's slide and flick gestures safe. Tapping the twin itself, rather than a button, keeps the eye on the card and the thumb where it already is, which is the fastest possible input. The twin highlight answers the asymmetry that bots read their whole view instantly; without it, the race would be about scanning a fanned hand, not reacting.

On bots, the engineer chose a notice roll then a reaction, with personality changing pace only. That keeps difficulty as the main lever (as spec 0005 set it) while giving each bot a feel, and it is cheap to tune against stated targets. The cross check showed that each colored card has exactly two copies, so only one seat ever holds the twin and no human ever races a bot's slam head to head. The real contest is a bot's slam against your held turn play, so the targets are set there: at a 600 ms play, a bot's slam cancels it at most 20% of the time on Easy, about half on Normal, and most of the time on Hard. A pure test (AC-11) guards those targets, and the arena suites guard balance, with only slam dials allowed to move, the same discipline specs 0007 and 0008 used.

Option 2 was the main contender for clarity, but in a 1.2 second race the eye jump costs too much. Option 3 is fun but slower and conflicts with existing gestures. Option 4 saves native work at the cost of the exact fairness spec 0001 promised.

The cue design follows from the hidden information rule: since windows open regardless of hands, a quiet ring on every slammable play reveals nothing and teaches the rhythm, and only your own twin makes it loud. The cross check also caught two runner failures this feature would have triggered (no `settle` after a tick, and a crash on a bot move made stale by a slam) and an early tap exploit, which the 150 ms claim floor closes. Outcome labels ("Too slow", "Slammed!") exist because an unexplained card snapping back reads as a bug, which breaks trust in exactly the place the game most needs it.
