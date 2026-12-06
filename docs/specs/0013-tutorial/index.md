# 0013. Tutorial: five short scripted drills on the real table, coached by Nova

**Date**: 2026-12-05
**Status**: In Progress

## Summary

The tutorial is five short drills (Basics, Chains, Slam-In, Shot Clock, Bomb), each about 30 seconds, played on the real match table with cards set up in advance so every lesson happens for sure. Nova, the careful bot, coaches in a small bubble: the table dims except the thing to touch, and only that action works until it is done. It starts on the first Play tap, can be skipped at any time, resumes at the drill you left, and ends in a real Blitz match against 2 Easy bots. A small "How to play" link on Home (and later a Settings row) replays any single drill.

## Requirements

**User stories**:
- As a new player, I want to learn the game by playing it, not reading, so that my first real match makes sense.
- As a new player, I want every twist taught once (chains, powers, slams, the clock, the bomb), so that none of them surprises me.
- As a player who already knows the game, I want to skip the tutorial in one confirmed tap, so that I am never trapped in it.
- As a player who was interrupted, I want to pick up at the drill I was on, so that I do not redo what I finished.
- As a returning player, I want to replay one drill, so that I can refresh a single rule fast.
- As a screen reader user, I want every coach line read out and every drill finishable, so that I can learn too.

**Acceptance criteria**:
- **AC-1**: Engine deal. `Setup` gains an optional `deal: Deal` (`src/engine/types.ts`): `hands: CardId[][]` (exactly one per seat, each length 1 to 20), `start: CardId` (the discard's only card), `drawTop: CardId[]` (drawn first to last, may be empty), `first: Seat`, and optional `meters: number[]` (one per seat). Validation in `assertValidSetup`, each failure a `RangeError` (a programmer error): every id exists in `deckFor(rules)` (so a Bomb id is only valid with the bomb twist on) and appears at most once across `hands`, `start` and `drawTop`; `start` passes `isNumberCard`; `first` is a seat in range; with `deal` set, the `handSize` and `seats × handSize ≤ 64` checks are skipped and instead the dealt cards plus `drawTop` must leave at least 1 card in the deck; `meters` needs the meter twist, each `0 ≤ m ≤ meterMax`, and `m === meterMax` only at a seat with a character. `createMatch` with a deal: seeds the RNG, places the hands and the start card, shuffles every remaining deck card once with the seed, builds the draw pile so `drawTop[0]` is drawn first, then the shuffled rest, sets each seat's meter (no `meterChanged` or `powerArmed` events), sets `activeColor` to the start card's color and `current` to `first`. Events in order: `matchCreated`, `dealt`, `startCardFlipped` with `returned: 0`, then `turnStarted` for `first`, as a normal setup. Without `deal`, `createMatch` is unchanged and draws the RNG exactly as before. `ENGINE_VERSION` goes from 6 to 7, with its comment line; the golden Classic replay (spec 0007 AC-1) compares moves and states, so its expected `engineVersion` fields update to 7 and nothing else changes (any other diff is a bug). Tests that pin the version (`api.test.ts`, golden) update the constant only. Rule tests cover each validation, the pile order, the meters, conservation, the event order, and that two deals with the same seed build the same state. Drill content finds card ids through a helper `cardId(face, color, copy = 0)` in `src/match/tutorial/cards.ts` that reads `deckFor(rules)`, so no raw id is hand typed.
- **AC-2**: Scripted bots. `src/bots/scripted.ts` exports `scriptedPolicy(turns: ScriptedTurn[]): Policy`. `ScriptedTurn` is plain JSON: `{ play: CardId[]; color?: Color; blitz?: true }`, `{ draw: true; keep?: true }`, `{ fire: PowerArgs | null }` or `{ wait: true }`. The shapes reuse `MoveIntent`, `Color` and `PowerArgs` from `@/engine`. The policy keeps one counter per seat and returns the next unused turn as a `MoveIntent` each time the runner asks that seat for a turn decision (once per `turnStarted` for the seat, and once more in stage `drawnDecision`). `{ draw: true }` draws; if the drawn card is playable, the next decision uses the following entry, which must be a `play` of that card or `{ draw: true; keep: true }` is shorthand for draw then keep in one entry. `fire` sends `firePower` and the same turn's next decision takes the following entry. `wait` returns `null`. When the list is used up it plays the first legal play, else draws, and the runner adds one breadcrumb (`tutorial`, `script ran out`). A scripted move the engine rejects goes down the runner's existing error path (spec 0004 AC-14). Scripted bots never slam and never make a late BLITZ! call. Unit tests cover each turn kind, the used up fallback and determinism.
- **AC-3**: Runner support. `MatchSetup` gains optional `drill: DrillSetup` (plain JSON): `{ deal: Deal; script: Record<Seat, ScriptedTurn[]>; twists: Partial<Twists>; fuseMs?: number; turnMs?: number; thinkMs: number }`. A drill session also sets `mode: 'blitz'` (so `MatchScreen` shows the Blitz HUD for whatever twists are on), `difficulty: 'easy'` (unused by scripted bots), a fixed `seed`, `lineup` and `characters` (all required with `drill`; `createMatchRunner` throws otherwise). `rulesFor` widens to `Pick<MatchSetup, 'seats' | 'mode' | 'relaxedClock' | 'drill'>`. With `drill` it returns `resolveRules('classic', { seats, twists: { ...allOff, ...drill.twists }, turnMs: drill.turnMs, fuseMinMs: drill.fuseMs, fuseMaxMs: drill.fuseMs })` (undefined fields keep the defaults), then the relaxed values on top when `relaxedClock` is set, so relaxed wins (spec 0010 AC-7, spec 0011 AC-8). `relaxedClock` is set from `deps.screenReaderOn()` at session start as today, and the runner publishes it in the store (`relaxedClock`) so the director reads the same value instead of asking again. In a drill session: `resolveCharacters` is skipped and `setup.characters` is used as given (`setup.character` is ignored); policies come from `scriptedPolicy(drill.script[seat])`; `botThinkMs` is replaced by `drill.thinkMs`; `rollSlam` returns null and `lateCallDelay` is never scheduled. A policy that returns `null` on its own turn queues nothing (instead of throwing at `runner.ts:1025`), and the seat is asked again only at its next `turnStarted`; outside a drill the throw stays. `restart()` in a drill reuses the setup's seed (the director never calls it, but it must not draw a new one).
- **AC-3a**: Hold. `MatchRunner` gains `hold(on: boolean)`, separate from pause. Session state gains `heldAtMs: number | null`. While held, active time is frozen at the hold instant (`activeNow` reads `heldAtMs` like `pausedAtMs`, and held time is added to `pausedTotalMs` on release, so every deadline, slam window, BLITZ! window and fuse freezes), every bot and deadline timer is cleared and rearmed on release, and `input()` still runs (its early return checks `pausedAtMs` only). A human input while held is stamped at the frozen active time; a slam tap is clamped by `slamStampToActive` into `[opensAt + SLAM_FLOOR_MS, closesAt − 1]` as today, so a tap at a frozen instant before the floor still lands as a valid claim. The director calls `hold(true)` synchronously inside the runner listener for the batch that carries the event it holds on (for the slam, `slamWindowOpened`), so no bot timer or settle runs in between. The runner publishes a hold the way it publishes a pause: `clock.pausedAtMs` carries the hold's start (so the ring, countdowns and audio freeze with no new reader), and the store gains `onHold: boolean` to tell a hold from a pause. Status and overlay do not change. Combinations: `pause` while held pauses (overlay shows) and `resume` returns to held; `hold(false)` while paused only clears the held flag and resume then runs normally; the skip panel and error panel never touch hold themselves (the director holds before opening the skip panel and releases on Keep learning). A pause that spans a hold follows the existing `spannedPause` touch drop rule. `hold` is idempotent. Runner tests cover: a held slam window claimed by a tap and won when released; a held BLITZ! window; a held fuse; a held deadline; pause during hold; release during pause; and inputs accepted while held.
- **AC-4**: Drills. `src/match/tutorial/drills/` holds five drills in this order: `basics`, `chains`, `slam`, `clock`, `bomb`, each one or more scenes (one scene = one `DrillSetup` plus its ordered steps). They teach exactly the beats in the Drill table below, with the seats, twists and lineup it names. Nova (`nova`) sits at seat 1 in every drill. `TUTORIAL_SCRIPT_VERSION` is `1`.
- **AC-5**: Steps. A step is `{ id, line, target, aimTarget?, allow, goal, hold, do, nudge?, screenReaderHoldOn? }` (`src/match/tutorial/types.ts`). `aimTarget` is where the spotlight moves while you aim a power, so the bubble clears the rival. `screenReaderHoldOn` names an event: with a screen reader on, the runner holds when it arrives while the step is current, and the step's first passing input releases it (AC-16). A step with `hold: true` holds as soon as it becomes current, inside the listener for the batch that completed the step before it, so a watch step whose goal is the trigger event (for the slam, `slamWindowOpened`) followed by a held step is how the director holds on an event. The fields: `line` is the coach text (12 words or fewer) or `null` for a watch step with no bubble change (the "Nova plays" beats); `target` is a spotlight key or `null`; `allow` lists the inputs that pass the gate (AC-6); `goal` is `'next'` (a tap on the bubble's Next), `{ input: 'blitz' | 'card' | 'draw' }` (the gate forwarded that input, used where the engine emits nothing yet: arming BLITZ!, a slam claim), or a `Goal`: `{ type: EngineEventType; where?: (e) => boolean }` matched against each event of a batch, where `where` is a pure predicate over that event (for example `e.seat === 0 && e.cards.length === 3`); `hold` says whether the runner is held while the step's line is shown (released by the Next tap, or by the step's first passing input); `do` is the ordered list of human inputs that perform the step (`{ tap: CardId } | { chain: CardId[] } | { draw } | { keep } | { color } | { blitz } | { slam } | { fire: PowerArgs | null } | { next } | { after: EngineEventType }`, where `after` waits for that event before the next input, as a tap timed to the table), empty for watch steps, used only by the headless suite (AC-19). Every "Nova plays" beat is a step with `line: null`, `allow: []`, and goal `cardsPlayed` (or `timeout`, or `cardDrawn`) on that bot's seat. Within one batch the director matches events in order and advances at most one step per matching event, so a batch that completes step N and also carries step N+1's goal completes both. The next step's line shows after the batch's animation budget (summed `durations`, as `Callouts.tsx` does). A scene ends after its last step.
- **AC-6**: Gate. The tutorial passes `MatchScreen` a gated runner (`src/match/tutorial/gate.ts`, the same `MatchRunner` interface). It wraps the input methods and checks `allow`: `tapCard` (passes if the card is in `allow.cards`; while that card is your slam twin this is the slam claim, as the runner already routes it), `playChain` (passes if the ids equal `allow.chain` as a set; a chain of one card is a tap and goes through the `tapCard` rule), `chooseColor` (in `allow.colors`), `cancelColor` (only with `allow.cancel`), `tapDraw` (`allow.draw`), `keep` (`allow.keep`), `slam` (the accessibility action, `allow.slam`), `tapBlitz` (`allow.blitz`), `firePower` (`allow.fire`, matching the target seat exactly, `null` for a power fired with no args or with `{ cards }`). `pause`, `resume`, `hold`, `markBombWarned`, `subscribe`, `onShake`, `peek`, `setPeek`, `replay` and `dispose` always pass; `restart` is blocked and does nothing. The gate reads the step's `allow` again at each input. A blocked card tap shakes that card, a blocked chain shakes its first card, a blocked draw shakes the draw pile, and a blocked power shakes the meter, through the gate's own `onShake` emitter (merged with the runner's); any other blocked input shakes nothing. Every block shows the step's `nudge` line (default "Not that one. Try the glowing one."), announced to screen readers, and play nothing. Inputs the engine rejects keep their existing feedback. While the skip panel, drill done card or fail line shows, every input is blocked silently.
- **AC-7**: Retry. A scene with a timed goal lists its fail goals (the Drill table names them: `slamWindowClosed` with `winner !== 0`, `null` included; your `timeout`; `bombExploded` with `holder === 0`). When one arrives, the bubble shows the scene's fail line, and 1500 ms later the scene restarts from its first step. Restart order: dispose the old runner, reset the match store to `initialMatchState` (as `useMatchRunner` does), reset the coach store's step and spotlight target, clear the gate's pending nudge, then create a fresh runner from the same `Scene` (same `DrillSetup`, seed, lineup, characters), which drops the old generation so the audio director clears its pending cues. The 1500 ms timer is cancelled on Leave, Skip and unmount. There is no limit on retries. The screen reader path of the slam drill cannot fail (AC-16), so its retry is unreachable there.
- **AC-8**: Spotlight. While a step has a `target`, a dim layer covers the screen except a rounded cutout around the target's window rect plus `space[2]` padding, with an outline in the theme's `focus` color pulsing as `playablePulse` does. A new token group `tutorial` in `src/ui/theme/tokens.ts` holds `scrim` (the table background at 70% alpha), `cutoutRadius` and `cutoutPad`, and `docs/DESIGN.md` gains a Tutorial section naming them, so the drift test covers them. Targets register through `useSpotlightTarget(key)` (`src/ui/tutorial/spotlightTargets.ts`, which also holds the bubble placement and `focusTarget`), which keeps the node ref (for focus, AC-16) and measures with `measureInWindow` on layout and again whenever the step's target changes and after each batch's animation budget (hands refan after plays). Hand cards and piles are `Animated.View`s in `render/table/`, so they register the same way. Keys: `hand-card:<id>`, `hand-cards:<id>,<id>…` (one bounding box around those cards), `draw-pile`, `discard-pile`, `blitz-button`, `color-picker`, `blitz-meter`, `fire-power`, `rival-chip:<seat>`, `shot-clock:<seat>`, `bomb-token`, `keep-button`; each mounts on the component that already carries the matching testID (`blitz-meter`, `fire-power` and the others listed in the match UI). The cutout moves between targets over `motion.duration.base`, and with Reduce Motion it cross fades. The dim layer itself takes no touches (`pointerEvents: 'none'`): every touch reaches the table, and the gate (AC-6) decides what passes. With `target: null` the table stays undimmed. Layout changes (rotation is locked; safe area changes) remeasure on layout.
- **AC-9**: Coach bubble. Nova's bubble (`src/ui/tutorial/CoachBubble.tsx`, testID `coach-bubble`, line testID `coach-line`) shows Nova's name as its heading (Nova has no character, and bots without one show no emblem, so there is no face to reuse), the line, a blocked input's nudge, and a Next button (testID `coach-next`, role `button`) only on `'next'` goals. It sits at the top, 140 design units down (`BUBBLE_TOP`, under the rival chips and the pause button), or at the bottom over your hand when the target's center is in the top half; with no target it sits at the top. The fail line shows in the bubble too, with no Next. A step with `line: null` leaves the previous line showing, dimmed to `inkDim`. Lines are the copy in the Line table below, verbatim.
- **AC-10**: Progress store. `src/stores/tutorialStore.ts` is a Zustand store with `persist` under the MMKV key `tutorial.progress` (through `src/stores/persist.ts`) holding the confirmed record: `status: 'new' | 'inProgress' | 'done'` (default `new`), `nextDrill: DrillId | null`, `outcome: 'finished' | 'skipped' | null`, `scriptVersion: number`. Invariants: `done` always has an `outcome`; `inProgress` always has a `nextDrill`. A pure `sanitizeProgress(stored: unknown): TutorialProgress` (unit tested) runs from both `persist` `migrate` and `merge`, as `sanitizePrefs` does in `settingsStore`: any broken field or broken invariant gives the default `new` record, except that a valid `status: 'done'` with a broken `outcome` keeps `done` with `outcome: 'finished'` (never nag a player who finished); an `inProgress` record whose `scriptVersion` differs from `TUTORIAL_SCRIPT_VERSION` (older or newer) restarts at `basics`; a `done` record stays `done` at any version. Writes: the first run sets `inProgress` with `nextDrill` = the drill when that drill's first scene starts, and moves `nextDrill` to the following drill when a drill's last step completes; the bomb drill's completion writes `done` with `finished` at that moment (before the drill done card). Replays never write it. In Expo Go (no MMKV) the record lives in memory, so the tutorial shows again after a reload; the design gallery gains a dev only "Reset tutorial" button (testID `dev-reset-tutorial`) that sets `new`.
- **AC-11**: First run entry. Home's Play (`play-button`) opens `/tutorial` instead of `/match` while `status` is not `done`, starting at `nextDrill` (or `basics`). Deep links to `/match` are never redirected. When the status is `done`, Play behaves exactly as before.
- **AC-12**: First run end. After the bomb drill (record already `done`, AC-10), the last drill done card shows "You're ready. Let's play for real!" with Next. Next sets the setup store to `mode: 'blitz'`, `rivals: 2`, `difficulty: 'easy'` (character unchanged, `random` included; the setup store is memory only, so a cold launch restores Home's defaults; superseded by [spec 0014](../0014-settings/index.md) AC-8: the setup is now saved, so Home reopens on this Blitz, 2 rivals, Easy setup after the first run), and the route does `router.replace` to `/match?seats=3&difficulty=easy&mode=blitz&character=<setupStore.character>`, so leaving that match goes to Home. On a first run, between drills a short card (testID `drill-done`) names the finished drill and the next one, with Next (testID `drill-next`). A replay shows no card: the drill's end returns straight to the list (AC-15). A drill session's `matchOver` (the basics drill ends by you going out) never shows the match's result panel or win burst: the tutorial route renders `MatchScreen` with a new optional `hideResult` prop that keeps the overlay at `none` on `over`, and the drill done card shows instead.
- **AC-13**: Skip. On a first run, a Skip control (testID `tutorial-skip`, role `button`, top corner, inside the safe area) is always visible. It holds the runner and opens a confirm panel (testID `skip-confirm-panel`): "Skip the tutorial? You can replay it from Home anytime." with Skip (testID `skip-confirm`) and Keep learning (testID `skip-cancel`). Skip sets `done` with `outcome: 'skipped'` and runs the AC-12 ending (setup store and match). Keep learning closes the panel and releases the hold.
- **AC-14**: Pause and leave. The pause button and the back gesture or Android back open the existing pause overlay. `PauseOverlay` gains an optional `variant: 'match' | 'tutorial'` prop (default `match`, unchanged), passed through `MatchScreen`. The tutorial variant shows Resume, Skip tutorial (testID `pause-skip-tutorial`, first run only, goes to the AC-13 confirm) and Leave (testID `tutorial-leave`), and hides Restart, the Home button, the table line and the dev tools. Leave disposes the runner and returns to Home on a first run (the record keeps `nextDrill`, so the next Play resumes at the start of that drill), or to the drill list on a replay. Backgrounding the app pauses as in a match (spec 0004).
- **AC-15**: Replay. Home always shows a small "How to play" link (testID `how-to-play-link`, role `link`) under Play, whatever the progress record says, styled as a secondary text button per `docs/DESIGN.md`. It opens `/tutorial?replay=1`: a drill list (testID `drill-list`, title "How to play" with the header role, one row per drill reading "Name · 30 s" with the accessibility label "Name, about 30 seconds", testIDs `drill-row-<id>`) and a Done control (testID `drill-list-done`) that goes back. The whole route plays the `music.match` scene, the list included, so the music does not change between the list and a drill. Picking a drill plays it alone with no Skip control, then returns straight to the list (no drill done card). Done and Leave use the same `goHome` rule as `/match` (`router.back()` when it can, else `router.replace('/')`), so a deep link with no history still lands on Home. `/tutorial` is reachable by deep link in production too; with the record `done` and no `replay` param it opens the drill list rather than a first run. A replay never writes the progress record and never starts a match. `#15 Settings` will add a row that opens the same route.
- **AC-16**: Screen reader. With a screen reader on (the store's `relaxedClock` from AC-3, so the runner and director agree): every coach line and nudge is announced through a new `announce(text)` in `src/services/screenReader.ts` (wrapping `AccessibilityInfo.announceForAccessibility`), focus moves to the spotlit control (`AccessibilityInfo.setAccessibilityFocus` on the registered ref, after the announcement), the dim layer is hidden from accessibility (the table's own labels stay), the Next button and Skip are reachable, timed scenes use the relaxed clock and fuse, and the slam drill's second scene keeps the hold on the window like the first (so no timed tap is ever required). Every gated action has an accessibility path the table already offers (card actions, the Slam action, the BLITZ! button, fire and aim actions).
- **AC-17**: Sound and music. The tutorial route plays the `music.match` scene. Every engine cue plays as in a match (spec 0012). One new UI cue, `tutorial.step`, plays with a `light` haptic when the goal of a step you performed is met (a step whose goal is not `'next'` and whose `do` is not empty): Nova's watch steps stay quiet, and Next already plays its own press cue; it is synthesized by `scripts/synth-sfx.py`, added to the Cue table in spec 0012 and to `assets/sounds/CREDITS.md`. A hold counts as a pause for the audio director: the runner publishes it through `clock.pausedAtMs` (AC-3a), which the director already watches, so on hold pending cues and countdowns clear and the fuse loop stops, and on release the fuse loop restarts as resume does. `tutorial.step` is a short soft two note rising chime (under 250 ms, mono, matched in loudness to `ui.tap`); exact synth parameters are tuned by ear like the rest of the set.
- **AC-18**: Observability. Each drill start, drill finish, scene retry, skip and leave adds one Sentry breadcrumb (category `tutorial`, data `{ drill, scene: index, step: Step.id, mode: 'first' | 'replay' }`). A scripted run error reports through the runner's `report` with the `MatchErrorContext` (its `setup.drill` makes it replayable). The tutorial error panel offers Skip this drill (testID `drill-skip-error`): on a first run it advances `nextDrill` as if the drill finished, on a replay it returns to the list.
- **AC-19**: Scripts proven headless. A Jest suite runs the director, gate and runner (no rendering) with fake timers. A scripted human performs each step's `do` input as soon as the step is shown (Next for `'next'` goals). Every scene of every drill reaches its last step with no engine rejection and no script ran out breadcrumb; a second pass per timed scene performs nothing (or the wrong card for the bomb) and checks the fail path restarts the scene identically (AC-7). The suite sums each drill's nominal time: active time from batches (bot think and animation budgets), plus 2500 ms per step whose `line` is non null, plus 1500 ms per human `do` (Next included), with `line: null` steps costing only their batch time. It fails if the five drills total more than 160 s.
- **AC-20**: Existing tests stay green. Jest tests that render Home or its route and tap Play (`HomeScreen.test.tsx`, `characters.test.tsx`, `homeRoute.test.tsx`, `homeRouteProduction.test.tsx`, and any other found by searching for `play-button`) set the progress store to `done` in `beforeEach`, and new Home tests cover both states. The production variant keeps the tutorial (it is a player feature). Every Maestro flow that taps `play-button` (`home.yaml`, `match.yaml`, `chains.yaml`, `characters.yaml`, found by search) runs a new subflow `e2e/subflows/skip-tutorial.yaml` right after its own `launchApp`, before anything else. The subflow taps Play, then `tutorial-skip` and `skip-confirm` only when `tutorial-skip` is visible, and relaunches without clearing state: the record stays `done` while the memory only setup chips are back on their defaults (superseded by [spec 0014](../0014-settings/index.md) AC-8: the setup is now saved, so the subflow taps the chips back to their defaults instead), so the calling flow runs exactly as before (Skip starts the Easy 3 seat match, which a flow about Home or the match must not inherit). It works whether or not the flow cleared state. Flows that open `/match` by deep link are unchanged.
- **AC-21**: Maestro. `e2e/tutorial.yaml` (dev build): clear state, tap Play, find `coach-bubble`, finish the basics drill by tapping each spotlit target, find `drill-done`, then Skip with confirm, find `match-screen`; relaunch without clearing state, tap Play, find `match-screen` directly (no tutorial). A second flow `e2e/tutorial-replay.yaml` opens How to play, plays the slam drill and returns to `drill-list`.
- **AC-22**: Smooth. On the iPhone 11 in `pnpm start:go:perf`, all five drills with sound, music and haptics on show under 1% janky frames on `JankMonitor`, with the spotlight moving and pulsing.
- **AC-23**: Playtest. Someone who has never played (not the engineer) finishes the first run in under 3 minutes from the first Play tap to the real match, without help, and can say what each twist does. The engineer reads every coach line in the app and approves the copy.

## Decision

**Chosen option**: Option 1: short scripted drills on the real table, set up by an engine `deal` option, driven by a step director with a gated runner, scripted bots and a runner `hold`.

The tutorial is real gameplay on the real table, made certain by a pure deal and a pure bot script, and guided by a thin layer that dims, gates and coaches without changing how a match works.

**Implementation skills**:
- `expo-router` (`expo/skills`, `.agents/skills/expo-router/`): the `/tutorial` route, `router.replace` into the first match, the replay query param.
- `expo-animation` (`expo/skills`, `.agents/skills/expo-animation/`): the spotlight cutout motion, pulse and Reduce Motion fallback.
- `reanimated-skia-performance` (`andreev-danila/skills`, `.agents/skills/reanimated-skia-performance/`): keeping the dim layer and pulse on the UI thread. Use only what fits Reanimated 4.7 and worklets 0.13.
- `react-native-mmkv` (`margelo/react-native-skills`, `.agents/skills/react-native-mmkv/`) and `zustand-persist-state` (`bkjain655/agent-skills`, `.agents/skills/zustand-persist-state/`): the progress store, versioned like `settingsStore` (store patterns only, the second is written for the web).
- `game-ui-ux` (`gamedev-skills/awesome-gamedev-agent-skills`, `.agents/skills/game-ui-ux/`): onboarding overlays, safe areas, accessibility minimums.
- `impeccable` (`pbakaus/impeccable`, `.agents/skills/impeccable/`): the critique pass on the coach bubble, spotlight and drill list.

**Calls made in the design pass** (pick, why, runner up):
- The rest of the deck shuffles under `drawTop` with the seed, so a drill names only the cards that matter. Runner up: list all 106 cards per scene (exact, but unreadable and fragile when the deck changes).
- `deal.meters` lets the chains drill start near full so one chain arms the power inside 30 s. Runner up: a smaller `meterMax` for the drill (changes the meter's look and teaches the wrong size).
- `hold` freezes the same active time base pause uses, through its own `heldAtMs` field, so input stays alive (pause's input guard checks `pausedAtMs` only) and status and overlay do not change. It is what makes "frozen until needed" and the frozen slam try work with no second time base. Kept over drill only long timers (cross check suggestion) because lines must never race a running clock. Runner up: turning twists off and on mid scene (the engine has no such move, and it would break replays).
- Retry restarts the scene from its `DrillSetup`, not a mid scene snapshot. Deals and scripts are deterministic, so a restart is exact, and scenes are short. Runner up: snapshot and restore engine state (spec 0001 rule 7 territory, more surface for a 10 s saving).
- The gate is a proxy runner, so `MatchScreen` and `render/` gain no tutorial branches beyond spotlight registration. Runner up: a `tutorial` prop through the table (touches every control).
- The director lives in `src/match/tutorial/` (reads batches, owns timers, writes a store) and the live coach state goes in `src/stores/coachStore.ts` (memory only). The UI reads the store, as it does for the match. Runner up: director inside the route component (untestable without rendering, and it needs timers).
- Drills use 2 seats except the bomb (3, so the bomb can pass on and blow on someone else). Fewer seats means less to read and faster turns. Runner up: 3 seats throughout (more realistic, slower).
- Nova sits at seat 1 in every drill, so the coach is also the rival you watch. The bomb drill adds Pixel, the clock drill keeps just Nova.
- Bot think time in drills is a flat `thinkMs` of 700. Real think time varies and would make the time budget and coach timing drift. Runner up: Easy think times (more natural, nondeterministic pacing).
- The 160 s headless budget leaves about 20 s of the scope's 3 minutes for drill done cards and slower readers. The playtest is the real check.
- The drill done card waits for a Next tap, so a slow reader is never rushed and the player feels each drill end. Runner up: auto advance after 2 s.
- The "How to play" link sits under Play as a quiet text button, so the one tap Play promise (spec 0006) and Home's hierarchy stay intact.
- One new cue (`tutorial.step`) only. Drill done reuses `ui.go`. Runner up: a cue per drill (more assets for little gain).

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

### Data model sketch (confirmed)

**`TutorialProgress`** (persisted, MMKV key `tutorial.progress`, Zustand `persist` version 1)

| Field | Type | Required | Meaning |
|---|---|---|---|
| `status` | `'new' \| 'inProgress' \| 'done'` | yes, default `'new'` | not `done` means Play opens the tutorial |
| `nextDrill` | `DrillId \| null` | non null exactly when `inProgress` | the drill to resume at |
| `outcome` | `'finished' \| 'skipped' \| null` | non null exactly when `done` | how the first run ended |
| `scriptVersion` | `number` | yes | `TUTORIAL_SCRIPT_VERSION` at the last write |

**Static content** (code, not persisted): `DrillId = 'basics' | 'chains' | 'slam' | 'clock' | 'bomb'` in that order. `Drill { id, name, scenes: Scene[] }`. `Scene { setup: DrillSetup; seats; lineup: BotId[]; characters: (CharacterId | null)[]; seed: number; steps: Step[]; fail?: { events: GoalMatch[]; line: string } }`. `Step` as AC-5.

**Engine and runner additions** (plain JSON, AC-1 to AC-3): `Setup.deal?: Deal`, `MatchSetup.drill?: DrillSetup`, `ScriptedTurn`.

**Coach state** (`src/stores/coachStore.ts`, memory only): `mode: 'first' | 'replay'`, `drill`, `scene`, `step`, `stepId`, `line`, `lineDim` (a watch step keeps the last line, dimmed), `target`, `aimTarget`, `showNext`, `panel: 'none' | 'skipConfirm' | 'drillDone' | 'fail'`, `nudge` and `nudgeKey` (a counter, so the same nudge twice still shows and shakes), `doneLine` and `lastDrill` (the drill done card).

### Drill table

Seats in play order. "You" are seat 0. Every drill is Blitz looking (twists listed are the only ones on). Fail events restart the scene (AC-7).

| Drill | Seats, lineup, twists | Scene and beats (steps in order) | Fail events |
|---|---|---|---|
| `basics` | 2: you, Nova. No twists. | 1. Intro, Next. 2. Play the card matching the top card's color (target that card). 3. Nova plays. 4. Play the Wild, then pick any color (the gate allows all four and cancel). 5. Nova plays. 6. Nothing matches: tap the draw pile (goal your own `cardDrawn` with reason `draw`); the drawn card does not match, so the turn passes. 7. Nova plays. 8. Play the card matching by number, other color. 9. Nova plays. 10. Tap BLITZ! to arm it (target `blitz-button`, allow `blitz`; goal `{ input: 'blitz' }`). 11. Play your second to last card (target that card; goal `blitzCalled` seat 0). 12. Nova plays. 13. Play your last card (the one you drew in step 6); goal `matchOver` (result panel hidden, AC-12). No hold anywhere (no timers run in Classic). The Wild comes before the draw, and the number match after it, so you never hold 1 card before the BLITZ! lesson (approved by the engineer on the iPhone, 2026-12-06). | none (no timers) |
| `chains` | 2: you (Frostbyte), Nova (no character). Chains, meter. `meters: [3, 0]` (a 3 card chain adds 2, filling 5). | 1. Slide across 3 same color cards in a row, the first matching the start card (`hand-cards`; allow that chain; goal `cardsPlayed` seat 0 with 3 cards; nudge "Slide across all three glowing cards."). 2. Meter full, target `blitz-meter`, held, Next releases. 3. Nova plays. 4. Tap Fire (target `fire-power`, `aimTarget` `rival-chip:1` while you aim), then tap Nova's chip (allow fire target 1; goal `powerFired` seat 0). 5. Firing keeps your turn: play the spotlit card (goal `cardsPlayed` seat 0). 6. `line: null`: watch `turnSkipped` on Nova. 7. Frozen line, target `rival-chip:1`, held, Next releases. Nova holds no action cards. | none |
| `slam` | 2: you, Nova. Slam-In. Nova's twin plays are number cards legal on the top card, never actions. | Scene A: 1. `line: null`: Nova plays the exact twin (same color and number) of a card you hold; goal `slamWindowOpened`. 2. Claim line, held (so the hold lands inside the listener for that batch, AC-3a); target the twin; allow that card and the Slam action; goal `{ input: 'card' }` (the claim is sent), which releases the hold. 3. `line: null`, goal `slamWon` seat 0 (arrives when the window closes after release). 4. Slams steal the turn, held, Next. Scene B: 1. Ready line, held, Next releases. 2. `line: null`, target your twin, allow it and the Slam action from the start (so a fast tap is never blocked), nudge "Wait for my twin, then tap fast."; Nova plays another twin at real speed; goal `slamWon` seat 0. With a screen reader on, `screenReaderHoldOn: 'slamWindowOpened'` holds the window like scene A (AC-16). The scene ends at the win, with no closing line. | Scene B: `slamWindowClosed` with `winner !== 0` |
| `clock` | 2: you, Nova. Shot Clock, `turnMs` 6000 (the real value). | 1. Before Nova's turn starts: held, target `shot-clock:1`, Next releases. 2. Nova `wait`s; goal `timeout` seat 1 (a 6 s watch). 3. Held (your turn's clock frozen), target `rival-chip:1`, explain the draw, Next releases. 4. Not held: target the three cards that play; allow all four of yours (one does not play, so you still have to look); goal `cardsPlayed` seat 0. | your `timeout` |
| `bomb` | 3: you, Nova, Pixel. Bomb, `fuseMs` 8000. `first: 2`. Pixel's Bomb is legal on the start card; no hand holds Skip, Reverse or a power. | 1. `line: null`: Pixel plays the Bomb; goal `bombLit` holder 0. 2. Bomb line, target `bomb-token`, held (so the hold lands on that batch), Next releases (fuse starts running). 3. `line: null` (the bomb line stays): target the three cards that play; allow your cards only, so drawing is blocked; goal `bombPassed` from 0. 4. `line: null`: Nova plays a Wild (so it lands on whichever card you chose), passing it to Pixel; goal `bombPassed` from 1. 5. Not held: digits line, target `bomb-token`; Pixel `wait`s; goal `bombExploded` holder 2 (about 4 s of fuse left at a normal pace). 6. Boom line, target `rival-chip:2`, held, Next. | `bombExploded` with `holder === 0` |

### Line table (draft copy, the engineer approves in the app per AC-23)

| Drill, step | Line |
|---|---|
| basics 1 | Hi, I'm Nova. Let's get you playing fast. |
| basics 2 | Match the top card's color. Tap this one. |
| basics 4 | Wilds go on anything. Then pick a color. |
| basics 6 | Nothing matches? Tap the deck to draw. |
| basics 8 | Same number works too, any color. |
| basics 10 | Two cards left. Tap BLITZ! to call your last card. |
| basics 11 | Now play this one. |
| basics 13 | Play your last card to win. |
| chains 1 | Same color, numbers in a row? Slide across them all. |
| chains 2 | Chains fill your Blitz Meter. Yours is full! |
| chains 4 | Fire your power. Freeze me! |
| chains 5 | Powers are free. Now play a card. |
| chains 1 nudge | Slide across all three glowing cards. |
| chains 7 | Brr. Frozen players lose their next turn. |
| slam A2 | You hold its twin! Tap it now, even off turn. |
| slam A4 | Slams steal the turn. Fastest tap wins. |
| slam B2 nudge | Wait for my twin, then tap fast. |
| slam B1 | Now at real speed. Watch for the twin. |
| slam B fail | Too slow! Let's go again. |
| clock 1 | Every turn has a shot clock. Watch mine. |
| clock 3 | Time's up! I draw a card and lose my turn. |
| clock 4 | Your turn. Play before your ring runs out. |
| clock fail | Out of time. Try again, a bit quicker. |
| bomb 2 | The bomb's on you! Play any card to pass it. |
| bomb 5 | Watch the digits. At zero it blows. |
| bomb 6 | Boom! Pixel draws 4. Don't be the one holding it. |
| bomb fail | Boom! Pass it faster next time. |
| drill done | Nice! Next up: {next}. |
| last drill done | You're ready. Let's play for real! |
| nudge (default) | Not that one. Try the glowing one. |

### State transitions

Progress: `new → inProgress` (first drill starts) → `inProgress` (each drill finish moves `nextDrill`) → `done` (`finished` after bomb, or `skipped` from Skip). `new → done (skipped)` when Skip is confirmed in the first drill. `done` never goes back. A version bump moves `inProgress` back to `nextDrill: basics`.

Tutorial screen (first run): `drill(nextDrill)` → `drillDone` → `drill(next)` … → `match`. Any state → `skipConfirm` → `match` or back. Any state → pause → Leave → Home. Replay: `list` → `drill(id)` → `list` → Done → back.

Scene: `step 1` → … → `last step` → scene end. A fail event in any step → `fail` (1500 ms) → `step 1` of the same scene with a fresh runner.

### API surface

| Surface | Kind | Key inputs | Key outputs | Errors |
|---|---|---|---|---|
| `createMatch(setup)` | engine fn | `setup.deal?` | `MatchState` | `RangeError` on a bad deal |
| `scriptedPolicy(turns)` | bots fn | `ScriptedTurn[]` | `Policy` | none (fallback plus breadcrumb) |
| `createMatchRunner(setup, deps)` | runner fn | `setup.drill?`, `lineup`, `characters` | `MatchRunner` | throws if `drill` without `lineup` or `characters` |
| `runner.hold(on)` | runner method | `boolean` | store `clock.pausedAtMs` and `onHold` | none |
| `MatchScreen` | UI props | `hideResult?`, `pauseVariant?` | none | none |
| `announce(text)` | service fn | `string` | none | none |
| `sanitizeProgress(stored)` | store fn | `unknown` | `TutorialProgress` | none |
| `gateRunner(runner, control)` | match fn | runner; `control` with `allow()` (the step's `Allow`, or `'silent'` under a panel), `passed(input)`, `blocked(input)` | `MatchRunner` | none |
| `createDirector(deps)` | match fn | drill list, mode, start drill, store, `screenReaderOn`, timers | `{ start, next, skip, leave, dispose }` | none |
| `/tutorial` | route | `replay?: '1'` | first run or drill list | unknown params ignored |
| `useSpotlightTarget(key)` | UI hook | spotlight key | ref and `onLayout` | none |

### Value sourcing

| Action | Value | Source |
|---|---|---|
| Play tap on Home | whether to open the tutorial | `tutorialStore.status` |
| Tutorial start | which drill | `tutorialStore.nextDrill`, else `basics`; replay: the picked row |
| Scene start | cards, first seat, meters | `Scene.setup.deal` (drill content) |
| Scene start | seed | `Scene.seed` (fixed per scene in drill content) |
| Scene start | lineup and characters | `Scene.lineup`, `Scene.characters` |
| Scene start | twists, fuse | `DrillSetup.twists`, `DrillSetup.fuseMs` |
| Scene start | relaxed timings | `deps.screenReaderOn()` read once by the runner at session start (spec 0010 AC-7), published as store `relaxedClock` for the director |
| Scene start | turn length | `DrillSetup.turnMs` (clock drill 6000), else the default |
| Scene start | card ids in deals and scripts | `cardId(face, color, copy)` over `deckFor(rules)` |
| Hold on, hold off | when | the step's `hold` flag, applied when the step becomes current (inside the batch that completed the step before it); with a screen reader, also the step's `screenReaderHoldOn` event; off at Next or the first passing input |
| Step chime | whether it plays | the step's goal is not `'next'` and its `do` is not empty (your own action) |
| Bot turn | the move | `DrillSetup.script[seat]`, next unused entry |
| Bot turn | think time | `DrillSetup.thinkMs` (700) |
| Step shown | line, target, allowed inputs, hold | `Step` fields in drill content |
| Step shown | when to show it | batch publish time plus summed `durations` (as `Callouts.tsx`) |
| Spotlight | cutout rect | `useSpotlightTarget` registry, `measureInWindow` |
| Bubble | top or bottom | the target rect's center vs screen middle |
| Step done | when | the goal event in a runner batch, or the Next tap |
| Fail | when, which line | `Scene.fail.events`, `Scene.fail.line` |
| Drill done card | next drill's name | `Drill.name` of the next id |
| First match | seats, mode, difficulty | constants `FIRST_MATCH = { rivals: 2, mode: 'blitz', difficulty: 'easy' }` in `src/match/tutorial/constants.ts` |
| First match | character | `setupStore.character` |
| Progress write | `scriptVersion` | `TUTORIAL_SCRIPT_VERSION` |
| Breadcrumb | drill, scene, step, mode | coach store |
| Time budget test | per drill nominal time | batch `durations`, 2500 ms per line, 1500 ms per action (AC-19) |

### Key invariants

- Engine purity holds: `deal` and `scriptedPolicy` use only the engine, bots and the seeded RNG. `MatchSetup.drill` is plain JSON, so a tutorial error report replays exactly.
- Without `deal` or `drill`, every engine and runner behavior is byte for byte unchanged (golden replay, arena suites).
- No scene can stall forever: every step's goal is reachable by an allowed input or a scripted bot move, and AC-19 proves it per scene.
- The tutorial never calls `apply` and `ui/` never imports `bots/`: drill content (which names bot ids and scripts) lives in `src/match/tutorial/`, and the UI reads the coach store.
- A replay never writes the progress record. Only the first run's director and Skip write it.
- `done` is permanent: nothing in the app sets it back to `new` (a reinstall does).
- Hold never hides input: while held, the gate still decides what passes.

### Security model

None beyond the app's existing model. All data is local game content and one progress record on the device. No personal data, no network, no new permissions.

### Configuration required

None. No new env vars, credentials or native modules (MMKV is already installed).

### Critical test scenarios

- Happy path: fresh install, Play, all five drills done by following the spotlight, drill done cards, then a 3 seat Easy Blitz match; relaunch and Play goes straight to a match. Verifies **AC-4**, **AC-5**, **AC-10** to **AC-12**, **AC-21**.
- Resume: leave during `slam`; Play resumes at the start of `slam`. Verifies **AC-10**, **AC-14**.
- Skip: Skip, confirm, `done` with `skipped`, first match starts; Keep learning resumes with the clock still frozen. Verifies **AC-13**.
- Retry: miss the real speed slam; the fail line shows and the scene replays identically. Verifies **AC-7**.
- Gate: tap a wrong card; it shakes, the nudge shows, nothing plays. Verifies **AC-6**.
- Engine deal: a bad deal (duplicate id, non number start, meter over max, missing meter twist) throws; a good deal conserves the deck and replays identically. Verifies **AC-1**.
- Hold: a held slam window claimed by a tap at the frozen time and won after release; pause during hold and release during pause. Verifies **AC-3a**.
- Chains: firing Freeze keeps your turn, you play, then Nova is skipped. Verifies **AC-4**.
- Basics end: going out shows the drill done card, never the result panel. Verifies **AC-12**.
- Script version bump: an `inProgress` record at version 0 restarts at `basics`; a `done` one stays done. Verifies **AC-10**.
- Screen reader: every line announced, focus on the target, the slam second scene held. Verifies **AC-16**.
- Headless scripts and the 160 s budget. Verifies **AC-19**.
- Old Maestro flows and Home tests still pass. Verifies **AC-20**.

## Build plan

Skateboard: a playable Basics drill on the iPhone first (the thinnest usable tutorial), then the gate and spotlight polish, then the twists, then entry and exit, then proof.

1. [x] **Engine deal and scripted bots.** `Setup.deal` with validation and rule tests, `ENGINE_VERSION` 7, golden replay unchanged; `src/bots/scripted.ts` with tests. Satisfies **AC-1**, **AC-2**.
2. [x] **Runner drill and hold.** `MatchSetup.drill`, the widened `rulesFor`, given characters, scripted policies, flat think time, no slam rolls or late calls, the null policy path, `relaxedClock` and `onHold` in the store, `hold(on)` with `heldAtMs` published through `clock.pausedAtMs`, and every combination test; the audio director treats a hold as a pause with no change. Satisfies **AC-3**, **AC-3a**, part of **AC-17**.
3. [x] **Basics drill playable on your iPhone, plain.** `src/match/tutorial/` (director, gate, constants, `basics` content), `coachStore`, `tutorialStore` with persistence and its migration rules, the thin `src/app/tutorial.tsx` route reusing `MatchScreen`, a plain coach bubble with Next and no dim yet, the drill done card, `MatchScreen`'s `hideResult` prop, Home's Play routing, the dev only Reset tutorial button, the Jest Home fix and `e2e/subflows/skip-tutorial.yaml` wired into the four flows. Run it in Expo Go. Satisfies **AC-4** (basics), **AC-5**, **AC-6**, **AC-9** (plain), **AC-10**, **AC-11**, **AC-20**.
4. [x] **Spotlight, Skip and leave.** The `tutorial` token group and its DESIGN.md section, `useSpotlightTarget` registration on every key, the dim layer with cutout, the `PauseOverlay` tutorial variant, `announce()` in the screen reader service, pulse and Reduce Motion fade, bubble placement, Skip with confirm, the pause overlay variant with Leave, breadcrumbs and the error panel's Skip this drill. Satisfies **AC-8**, **AC-9**, **AC-13**, **AC-14**, **AC-18**.
5. [x] **The twist drills and the ending.** `chains`, `slam`, `clock`, `bomb` content with scenes and fail lines, scene retry, the first run ending into the Easy Blitz match, the screen reader behavior, `tutorial.step` cue and credits, music scene, and the headless drill suite with the time budget. Satisfies **AC-4**, **AC-7**, **AC-12**, **AC-16**, **AC-17**, **AC-19**.
6. [x] **Replay.** The How to play link on Home, the drill list, single drill replay returning to the list, no progress writes. Satisfies **AC-15**.
7. [x] **Proof.** `e2e/tutorial.yaml` and `e2e/tutorial-replay.yaml` written (run once a dev build exists), iPhone perf run through all drills, the new player playtest timed, the engineer's copy approval, an Impeccable critique of the bubble, spotlight and list (deferred like the others until a simulator is available). Satisfies **AC-21**, **AC-22**, **AC-23**.

## Consequences

**Positive**:
- Every twist is guaranteed to appear and be practiced, on the exact table and controls the player will use for real.
- `deal` and scripted bots are reusable: future modes (Rule Shifts, daily challenges) and bug repros can set up any exact table.
- The tutorial adds no branches to the match code path beyond `drill` and `hold`; `MatchScreen` takes a gated runner it cannot tell apart.

**Negative / tradeoffs**:
- Drill content is hand authored card ids and scripts. Any rule change that alters what a scripted move does breaks a drill; AC-19 catches it in CI, but someone must re-author the scene.
- `ENGINE_VERSION` bumps for a setup option no real match uses.
- Copy and timing need tuning by hand; the 160 s budget is a model, only the playtest proves the 3 minutes.
- In Expo Go the progress record does not persist, so the tutorial shows on every reload until the dev build (the Maestro skip subflow covers tests, not your patience).
- Each scene adds a little to every new player's path: if a twist changes, the tutorial must change with it.

**Neutral**:
- A new `src/match/tutorial/`, `src/ui/tutorial/` and two stores. Settings (#15) adds one row that opens `/tutorial?replay=1`.
- Analytics (#17) can read the same breadcrumb points as events for tutorial drop off.

## Follow-up

- [ ] #15 Settings: add a "How to play" row opening `/tutorial?replay=1` (done bar for "replay from settings").
- [ ] #17 Analytics: turn the AC-18 breadcrumb points into events (drill start, finish, retry, skip, leave) for the drop off funnel.
- [x] Spec 0012: add `tutorial.step` to the Cue table when this lands (its Follow-up asked for exactly that). Done 2026-12-06; the SFX count there is now 38.
- [ ] Specs 0007 to 0011 each list a tutorial follow-up; tick them when the matching drill ships.
- [ ] Multiple languages (deferred): coach lines live in drill content as plain strings; move them to a string table when localization is designed.
