# 0004. Match table: rationale

The decision record for [index.md](index.md). `/develop` does not need this file.

## Context

Release 1 is the skateboard: open the app, play a classic match against bots, call BLITZ!, win or lose. The engine (0002) is done and pure. It refuses every move until the runner says the last animation has landed (`settle`) and only learns about time through moves. The design system (0003) delivers cards, controls, tokens and a jank monitor, but no screen that plays a match. Spec 0001 left three calls to this feature: how long each event is shown on screen, when input opens relative to the animation queue, and (an open item from the scaffold) how a tap gets its timestamp, since Gesture Handler 3.3 sends none on iOS or Android.

The forces that shaped the design:
- **Where you test.** You have an iPhone 11 running Expo Go and a 2015 Mac that can't build or simulate SDK 58. You have no Apple developer account and no money for cloud simulators. Anything that needs a native module outside Expo Go (MMKV) or paid infrastructure (Maestro cloud, Expo hosted simulators) can't be checked now.
- **Order of features.** #5 comes before Bot opponents (#6) and Home & setup (#7), yet a match needs opponents and an entry point to be playable at all.
- **Fairness and replay.** Bots and the UI must see only what their seat may see, and any bug must replay from seed plus moves.
- **Feel.** The game is called Blitz. The table must feel fast and arcade like with one thumb, and hold 60fps on the reference phones.
- **Growth.** Release 2 adds chains, slams, the shot clock and the bomb. The table must take those without being rewired.

## Options considered

### Option 1: Runner driven table with a presentation budget (chosen)

An imperative runner owns state, the active clock and every timer. It sends `settle` when each event batch's budget table time elapses (0001 rule 5), publishes seat 0's view to a small store, and pushes filtered events to a UI thread timeline.

**Pros**: deterministic, unit testable with fake timers; timing never depends on the UI finishing; matches 0001 and 0002 exactly; twists only add budget rows and event handlers.
**Cons**: the runner is the most intricate code in the app; the budget numbers need tuning by feel.

### Option 2: State diff rendering with layout animations

React rerenders the table from each new view, and Reanimated layout animations (entering, exiting, layout transitions keyed by card id) move cards between containers. The runner sends `settle` after a fixed delay.

**Pros**: the least code; no event timeline to write.
**Cons**: diffs can't express "Volt drew 4 then Block skipped Nova" in order, so events blur together; layout animations rerender React on every move, which strains the frame budget on mid range Android; cross container flights (hand to discard) are awkward with layout animations.

### Option 3: Settle on animation completion

Like Option 1, but the timeline reports back when animations finish (a callback from the UI thread), and the runner settles then.

**Pros**: settle always matches what's on screen, with no budget table.
**Cons**: 0001 rule 5 rejects it. A dropped callback, a backgrounded app or a Reduce Motion path stalls the match, and timing becomes device dependent, so replays and later online play diverge.

## Rationale

Option 1 is the only one that keeps the engine's time contract deterministic while still looking good. The budget table means timing lives in data that tests can read, not in whatever the device managed to animate, which protects replay and the future online server. Option 2 would ship a first slice faster, but it fights the 60fps bar and loses event order, which is exactly what a fast card game needs to show. Option 3 is simply the failure mode 0001 already ruled out.

The Expo Go constraint drove two calls: matches stay in memory (MMKV would block testing on your phone), and verification is Jest plus a manual iPhone checklist, with Maestro flows written but run later. The feature order drove the starter bot and the temp Play button. Both are thin and live exactly where #6 and #7 will replace them.

### Your calls during design (2026-12-02)

Starter bots in the opponent seats · a temp Play button on home · 2, 3 and 4 seat layouts · in memory only · tap or flick to play · the drawn card lands raised with a Keep button · a four way color picker around the pile · BLITZ! armed or late · squeeze, then two rows · opponent chip with a fan of backs · color ring, direction arrows, penalty badge and action callouts · hand lights up plus a "Your turn" banner · buffer one early tap · snappy pace · bot think time 0.5 to 1.2 s seeded · UI thread tap stamps (changed to JS stamps after the cross check, see below) · result overlay with placings, your stats, and time and turns · pause with Resume, Restart and Quit · rematch with the same table and a new seed · auto sorted hand · placeholder neon names · this data model · design from DESIGN.md and the gallery · `/match` with params · dev peek · error panel plus Sentry · Jest plus an iPhone checklist · starter bot plays when it can · bots miss BLITZ! 20% of the time · burst on win, calm on loss · BLITZ! bottom right · the jezweb Zustand skill.

### Calls settled by me (each with its runner up)

- **Presentation budget numbers** (table in index.md), tuned to "about 0.6 s from an opponent's move to your turn". Runner up: the relaxed set (400 ms flights).
- **Compression**: scale a batch proportionally to fit 2000 ms, which keeps every settle well under the engine's 5000 `maxSettleMs`. Runner up: skipping animations past a count (abrupt).
- **Side effect events from `tick`** (BLITZ! penalty draws) animate at once and never wait, matching 0002's rule that side effects never wait for `settle`. Runner up: queueing them behind the current batch (delays a penalty you need to see).
- **Input grace of 80 ms** on deadline timers, so a tap stamped before a deadline still counts when JS receives it slightly late. Runner up: no grace, which lets a busy JS thread steal a BLITZ! call.
- **`hand.rowMax` starts at 12, not 14.** At 14 cards a card's visible strip is about 22 units, half the 44 unit touch minimum. At 12 it's about 26. You asked for "about 14", so this is a starting value to tune on the phone. Runner up: 14.
- **Runner dependencies are injected** (clock, timers, seed source, store, report), so Jest drives full matches with fake timers. Runner up: module singletons (hard to test).
- **The store is a single Zustand store reset per match.** Runner up: a store created per runner and passed by context (cleaner isolation, more plumbing for no Release 1 gain).
- **Roster names**: You, Volt, Nova, Pixel. Original and short enough for the chip. Runner up: generic "Bot 1".
- **Sort order**: color in `COLORS` order, numbers ascending, then Block, Flip, +2, then Prism, Prism +4. Runner up: actions first.
- **Errors**: a frozen match with a panel, never a retry. A rejected bot move means the policy and the hints disagree, which AC-18 of 0002 says can't happen, so it must be loud.
- **Keep awake** only while dealing or playing, so a paused or finished match lets the phone sleep.

### Cross check (Sonnet, 2026-12-02)

A read only review against the real engine code found 14 decision gaps, and you applied every recommended fix. The main ones: the view is published after every `apply`, and the timeline reconciles to it at batch end. Early taps are held without a hint check, since the engine reports nothing playable while settling. No `settle` is sent after the winning play. One `pump` loops due ticks before any move. Late taps after a tick are dropped. Pause timers are kept in active time. Penalty draws are budgeted once. A `FilteredEvent` type with `card: null` hides other seats' draws. The starter bot conforms to the engine's `Policy` and keeps its RNG order fixed. The result reason is copied from the engine. Route params go through a strict validator. It also added a generation guard and effect scoped runner creation.

You also took its simpler path for tap time: JS thread stamps for Release 1, since only BLITZ!'s 2 s window is timed. UI thread stamping and its clock proof move to #10 Slam-In, which actually needs them. Runner up: UI stamps now (more work, no Release 1 gain).
