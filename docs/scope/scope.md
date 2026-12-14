# Scope: Blitz Deck

Blitz Deck is an original, fast, neon arcade card game for iOS and Android. You match cards by color or number, chain combos, slam in out of turn, beat the shot clock and dodge the bomb to empty your hand first. v1 is solo play against AI bots with personalities. It is the flagship title of a new AI gaming agency, so the quality bar is very high.

**Build approach:** Skateboard (make the core match playable and fun first, then grow it release by release, shippable at every step).
**Workflow:** Beta (after develop: check verify, then test). This is the project default level of rigor. `/architect` is the recommended first stop for a feature with a real decision, but you can skip it when you already know the build. Any feature can carry its own tag (e.g. `· GA`) to do more or less.

_These are recommendations to keep your build orderly, not requirements. Skip anything that does not fit: if you already know how to build a feature, use `/develop` and skip `/architect`. You decide when a feature is `done`._

**Product calls already made:** original branding only (own colors, art, and a "BLITZ!" last card call), free with ads plus a one time "remove ads" purchase, no fixed deadline (quality over speed), bots first with online play later.

## At a glance

| # | Feature | Phase | Status |
|---|---------|-------|--------|
| 1 | Stack & architecture | Foundation | in-progress |
| 2 | Coding standards & tooling | Foundation | done |
| 3 | Game rules engine & state model | Foundation | done |
| 4 | Design system & neon UI foundation | Foundation | done |
| 5 | Match table | Release 1 | in-progress |
| 6 | Bot opponents | Release 1 | done |
| 7 | Home & match setup | Release 1 | in-progress |
| 8 | Combo chains & Blitz Meter | Release 2 | in-progress |
| 9 | Characters & Blitz Powers | Release 2 | in-progress |
| 10 | Slam-In | Release 2 | in-progress |
| 11 | Shot Clock | Release 2 | in-progress |
| 12 | Hot Potato Bomb | Release 2 | in-progress |
| 13 | Sound, music & haptics | Release 3 | in-progress |
| 14 | Tutorial | Release 3 | in-progress |
| 15 | Settings | Release 3 | in-progress |
| 16 | Profile, XP & unlocks | Release 4 | in-progress |
| 20 | Build & release pipeline | Release 5 | in-progress |
| 17 | Analytics & crash reporting | Release 5 | in-progress |
| 18 | Ads & remove ads purchase | Release 5 | in-progress |
| 19 | Store listing & legal | Release 5 | planned |

## Foundations

### 1. Stack & architecture · in-progress
Choose the mobile stack (app framework, rendering and animation approach for 60fps card motion and particles, state handling, local storage) and scaffold a runnable app.
**Done when:** the stack is recorded in a spec, and the empty app boots on an iOS and an Android device or simulator.
spec [0001](../specs/0001-stack-architecture/index.md) · code in `src/` (scaffold: `app.config.ts`, `eas.json`, `src/render/spike/`)
- [x] Decide the stack (spec): `/architect stack & architecture`

### 2. Coding standards & tooling · done
Capture conventions and tooling from the real scaffolded app, then install lint, format, type strictness and pre-commit checks.
**Done when:** root `AGENTS.md` reflects the real stack, and lint, format and typecheck run clean.
spec [0001](../specs/0001-stack-architecture/index.md) (rules 1 and 2) · code in `eslint.config.js`, `.prettierrc.json`, `.husky/pre-commit`, `package.json` scripts
- [x] Capture conventions + tooling choices: `/audit`
- [x] Build it: `/develop coding standards & tooling`

### 3. Game rules engine & state model · done · GA
The heart of the game: a pure, deterministic rules engine that owns the deck, hands, turns and every rule, including chains, the meter, Slam-In, the shot clock and the bomb. The UI and bots only send moves and read state.
**Done when:** the full rulebook (deck makeup, action cards, BLITZ! call and penalty, all four twists) is written in the spec; a full match can be simulated headless with seeded randomness; and illegal moves are rejected.
spec [0002](../specs/0002-game-rules-engine-state-model/index.md) (twist rules AC-19 to AC-24 are built by #8, #10, #11, #12) · code in `src/engine/` (twist slots in `src/engine/rules/`, tests in `src/engine/__tests__/`)
- [x] Design it (spec): `/architect game rules engine & state model`
- [x] Build it: `/develop game rules engine & state model`
  - [x] Foundations: test tooling, types, card table, rulesets, seeded RNG with golden vectors (AC-1, AC-3, AC-16)
  - [x] Match core: `createMatch`, time contract, `settle`/`tick`, error results (AC-1, AC-2, AC-12, AC-13)
  - [x] Classic rules: plays, actions, stacking, drawing, reshuffle, BLITZ!, going out, ranking, stall guard, stats (AC-4 to AC-11, AC-17)
  - [x] Read side and twist seams: `view`, `legalPlays`, `chainNext`, `TWIST_DISABLED` (AC-14, AC-16, AC-18)
  - [x] `simulate` plus the property suite over 1000 seeds (AC-2, AC-3, AC-12, AC-14, AC-15, AC-18)
- [x] Verify it: `/check verify game rules engine & state model`
- [x] Test it: `/test game rules engine & state model`
- [x] Review it (fresh model): `/check review game rules engine & state model`
- [x] Document it: `/document game rules engine & state model`

### 4. Design system & neon UI foundation · done
Neon arcade visual language: palette, type, glow and particle style, motion rules, card face design and base components. Research the best design tooling first (impeccable, ui-ux-pro-max and others) and record the choice.
**Done when:** `design.md` covers color, type, spacing, motion and card art direction; base components (card, button, panel, meter) render on device at 60fps; and the look is clearly original.
spec [0003](../specs/0003-design-system-neon-ui/index.md) (60fps proven on iPhone 11 in Expo Go perf mode; the Android reference check is deferred to #20, see the spec's Follow-up) · code in `src/ui/theme/` (tokens), `docs/DESIGN.md`, `src/ui/` (controls, `gallery/`), `src/render/cards/`, `src/render/effects/`, route `src/app/dev/design-gallery.tsx`
- [x] Design it (spec): `/architect design system & neon UI foundation`
- [x] Build it: `/develop design system & neon UI foundation`
  - [x] Foundations: deps, skills (you read and install), PRODUCT.md, tokens, theme, motion, fonts, color lint (AC-1, AC-2, AC-8, AC-9, AC-11, AC-12, AC-15) · skills reviewed and installed, `docs/PRODUCT.md` written from your answers
  - [x] Glowing card on your iPhone: baked glow, `Card`, table, Design Gallery with jank meter (AC-3, AC-5, AC-13) · checked on the iPhone 11 (2026-12-02)
  - [x] Full card set and UI components: every face, size and state, button, panel, meter, chip, badge, icons (AC-3 to AC-8, AC-15)
  - [x] Effects, tiers and the 30 second iPhone stress proof (AC-9, AC-10, AC-12, AC-13) · iPhone 11 run passed: 30 s, 0 to 0.5% janky, tier stayed high (recorded in `verify.md`)
  - [x] DESIGN.md and originality sign off with Impeccable critique (AC-2, AC-14, AC-15) · `docs/DESIGN.md` and its drift test landed; critique (16/24) and audit (15/20) run on your iPhone screenshots, all findings fixed (F5 by an AC-4 update: `playable` now raised 6); you checked the fixes on the iPhone and signed off (2026-12-02)
- [x] Verify it: `/check verify design system & neon UI foundation` · 2026-12-02: commands run by the agent (check, 263 tests, lint probe); the 17 on screen steps run by you on the iPhone 11 in Expo Go and reported passing (no screenshots); Maestro and the code edit, airplane mode and Low Power value steps left open (see `verify.md`)
- [x] Test it: `/test design system & neon UI foundation` · 2026-12-02: 91 new tests for the controls, motion, scale, store and the gallery's production redirect; 354 pass

## Release 1: Core match vs bots (the skateboard)

The smallest version worth shipping: open the app, start a match against bots, play classic match by color or number with action cards, call BLITZ!, and win or lose. No twists yet. This is where we find out whether the game is fun.

### 5. Match table · in-progress
The main game screen: your hand, opponents, discard and draw piles, turn indicator, BLITZ! button, and win and lose screens, with satisfying card animations.
**Done when:** you can play a full match start to finish with one thumb; legal cards are highlighted; every move animates smoothly; and a result screen offers a rematch.
spec [0004](../specs/0004-match-table/index.md) · code in `src/match/`, `src/bots/starter.ts`, `src/stores/matchStore.ts`, `src/render/table/`, `src/ui/match/`, `src/app/match.tsx`
- [x] Design it (spec): `/architect match table`
- [x] Build it: `/develop match table`
  - [x] Starter bots and headless runner: pump, publish, budget, held tap, pause, errors, Jest over many seeds (AC-9, AC-10, AC-11, AC-14, AC-15, AC-16)
  - [x] Playable table on your iPhone: `/match`, temp Play button, tap to play and draw, flights, plain result with Rematch (AC-1, AC-2, AC-3, AC-5, AC-6, AC-13)
  - [x] Full interaction: flick, Prism picker, Keep, BLITZ! both ways, early tap, two row hand, 2 and 3 seats, turn banner (AC-3 to AC-7, AC-10)
  - [x] HUD, feel and safety: color ring, arrows, penalty badge, callouts, win burst, full result, pause, error panel, dev peek (AC-2, AC-8, AC-12 to AC-15, AC-17, AC-18)
  - [x] Proof: component tests, Maestro flow written, iPhone checklist and perf run, Impeccable critique (AC-17, AC-18) · 2026-12-02: the Impeccable critique is deferred until the new Mac can run an iOS simulator (verify.md, build task 6)
- [ ] Verify it: `/check verify match table`
- [x] Test it: `/test match table`

### 6. Bot opponents · done
1 to 3 AI opponents with distinct personalities (aggressive, cautious, chaotic) and difficulty levels, playing through the same engine moves as you.
**Done when:** bots always make legal moves with human-like pacing; personalities feel noticeably different; and at least one difficulty beats a casual player sometimes.
spec [0005](../specs/0005-bot-opponents/index.md) · code in `src/bots/`, `src/match/runner.ts`, `src/match/params.ts`, `src/stores/matchStore.ts`, `src/ui/PlayerChip.tsx`, `src/render/table/Opponents.tsx`, `src/ui/match/PauseOverlay.tsx`
- [x] Design it (spec): `/architect bot opponents`
- [x] Build it: `/develop bot opponents`
  - [x] Bot core, pure: roster, lineup, tuning, scoring, awareness, RNG order, think time, late call delay (AC-1, AC-4 to AC-8, AC-10)
  - [x] Runner wiring: difficulty and lineup in setup, bot queue with late calls, `seatMeta`, starter bot kept for tests only (AC-1, AC-2, AC-9, AC-10, AC-14, AC-15)
  - [x] Route and UI: `difficulty` param, chip tags and labels, pause overlay line, run on the iPhone (AC-2, AC-3)
  - [x] Arena and proof: parity test, first sweep, legality, win rate and fingerprint suites, tuning (AC-4, AC-11, AC-12)
  - [x] Playtest: 3 or more matches per difficulty on the iPhone (AC-13)
- [x] Verify it: `/check verify bot opponents` · 2026-12-03: all 17 command and value steps run by the agent and passing (arena 7 of 7, 115 other tests, `pnpm check`, starter grep clean); the 11 iPhone steps run by you on the dev build and reported passing; the 2 seat and junk difficulty routes covered by `paramsBudget.test.ts` since deep links would not open
- [x] Test it: `/test bot opponents` · 2026-12-03: 531 of 531 tests passing outside the arena (arena 7 of 7 and the fingerprint measure passing too), `pnpm check` clean; added Nova's Wild +4 hold (AC-6), Pixel's odd draws and keeps (AC-7), the starter import scan (AC-15) and the Home dev buttons in both variants (AC-2)

### 7. Home & match setup · in-progress
Branded home screen with Play, plus quick setup (number of bots, difficulty) that drops you into a match.
**Done when:** you go from app launch to a dealt match in two taps or fewer.
spec [0006](../specs/0006-home-match-setup/index.md) · code in `src/ui/home/`, `src/app/index.tsx`, `src/stores/setupStore.ts`, `src/ui/ChoiceChips.tsx`
- [x] Design it (spec): `/architect home & match setup`
- [ ] Build it: `/develop home & match setup`
  - [x] Setup store and chips: `setupStore`, `ChoiceChips`, difficulty words, gallery entry, pause overlay switch (AC-2, AC-3, AC-5, AC-9)
  - [x] Home screen: hero fan, chip rows, hint, Play with the focus guard, thin route, dev block in a ScrollView, home tests updated (AC-1, AC-3 to AC-6, AC-8, AC-9)
  - [x] Entrance motion: once per process fan in, wordmark fade, Reduce Motion fade (AC-7)
  - [ ] Device check: `e2e/home.yaml`, iPhone run, SE layout in a simulator (AC-1, AC-4, AC-5, AC-7)
- [ ] Verify it: `/check verify home & match setup`
- [x] Test it: `/test home & match setup`

## Release 2: The twists (what makes it Blitz Deck)

### 8. Combo chains & Blitz Meter · in-progress
Play runs (same color, consecutive numbers) or sets (same number) in one turn. Longer chains fill your Blitz Meter, shown with escalating neon feedback.
**Done when:** you can select and play a chain in one gesture; the meter fills by chain length; and bots use chains too.
spec [0007](../specs/0007-combo-chains-blitz-meter/index.md) · code in `src/engine/rules/chains.ts`, `src/engine/rules/meter.ts`, `src/match/chainMap.ts`, `src/render/table/Hand.tsx`, `src/ui/match/ChainFeedback.tsx`, `src/bots/policy.ts`
- [x] Design it (spec): `/architect combo chains & Blitz Meter`
- [x] Build it: `/develop combo chains & Blitz Meter`
  - [x] Engine twists: chains and meter rules, `builtTwists()`, golden Classic replay, property suite with chains on (AC-1, AC-2)
  - [x] Mode and a playable chain on your iPhone: Mode chip, `mode` param, `ChainMap`, press and slide, lift and cancel, staggered flight, plain HUD meter (AC-3 to AC-10, AC-12)
  - [x] Bots chain: candidates from `chainNext`, scoring, `chainCap`, BLITZ! flag, measuring sweep, Blitz arena suites, Classic unchanged (AC-18 to AC-21)
  - [x] Feel and HUD: rival pips, three feedback tiers, chain hint glow, BLITZ! arming, longest chain line, accessibility chain actions, DESIGN.md and tokens (AC-11, AC-13 to AC-17)
  - [x] Proof: tests, `e2e/chains.yaml`, iPhone perf run with a 4 card burst, playtest, Impeccable critique (AC-22, AC-23) · 2026-12-03: the iPhone perf run and playtest confirmed by you; the Impeccable critique is deferred until the new Mac can run an iOS simulator, and `e2e/chains.yaml` runs once a dev build exists (verify.md, build task 5)
- [ ] Verify it: `/check verify combo chains & Blitz Meter`
- [x] Test it: `/test combo chains & Blitz Meter` · 2026-12-03: 5 gap tests added (pause and stage clear a chain, Reduce Motion chain feedback); they caught a chain that came back after pause, fixed in `Hand.tsx`

### 9. Characters & Blitz Powers · in-progress
A roster of original characters, each with a signature Blitz Power (for example Freeze, Steal, Wildfire) that fires when the meter is full.
**Done when:** you can pick a character before a match; each power has a distinct effect and animation; bots pick and use characters; and no power wins a match on its own.
spec [0008](../specs/0008-characters-blitz-powers/index.md) · code in `src/engine/characters.ts`, `src/engine/rules/powers/`, `src/engine/rules/turns.ts`, `src/match/characters.ts`, `src/bots/policy.ts` (fire step), `src/ui/match/FireControl.tsx`, `src/ui/match/PowerBanner.tsx`, `src/render/effects/PowerFx.tsx`, `src/ui/PowerStatus.tsx`, `src/ui/home/CharacterPicker.tsx`, `e2e/powers.yaml`
- [x] Design it (spec): `/architect characters & Blitz Powers`
- [ ] Build it: `/develop characters & Blitz Powers`
  - [x] Engine powers: roster, power registry, Freeze, Wildfire, Steal, Shield, legal plays, simulation (AC-1 to AC-7)
  - [x] Pick and fire: Home tile, picker sheet, character resolution, aim mode, accessibility firing (AC-8 to AC-13, AC-17)
  - [x] Bots fire: favorites, fire step and scoring, balance arena 20 to 30% (AC-19 to AC-22)
  - [x] Feel and HUD: cut in banner, power effects, frozen and shielded status, rival info, result line (AC-14 to AC-16, AC-18)
  - [ ] Proof: Maestro flow, iPhone perf run, playtest as each character (AC-23, AC-24)
- [ ] Verify it: `/check verify characters & Blitz Powers`
- [x] Test it: `/test characters & Blitz Powers` · 2026-12-04: 834 of 834 tests passing (3 skipped), `pnpm check` clean; gap pass added your character pick in the setup store (AC-9) and your Blitz pick and resolved characters in the error report (AC-11). AC-25's bomb combos wait for #12, which builds the bomb

### 10. Slam-In · in-progress
When someone plays a card that exactly matches one you hold (same color and number), you can slam yours in out of turn. Fastest tap wins, and turn order jumps to you.
**Done when:** a slam window opens with clear feedback; you and the bots race fairly (bot reaction times tuned per difficulty); and simultaneous slams resolve the same way every time.
spec [0009](../specs/0009-slam-in/index.md) · code in `src/engine/rules/slam.ts`, `src/match/runner.ts`, `src/bots/policy.ts`, `src/bots/tuning.ts`, `src/bots/arena.ts`, `src/render/table/Hand.tsx`, `e2e/slam.yaml`
- [x] Design it (spec): `/architect Slam-In`
- [ ] Build it: `/develop Slam-In`
  - [x] Engine: slam rules, twin helpers, rule tests, simulation (AC-1 to AC-4)
  - [x] Slam it, plain: UI thread stamps, clock calibration, routing, settle after ticks, outcomes, accessibility, result line (AC-5 to AC-7, AC-15 to AC-18)
  - [x] Bots race: slam roll and dials, stale entry drops, arena mirror and tuning, race targets (AC-8 to AC-11)
  - [x] Feel: draining ring, SLAM! beat, labels, Reduce Motion (AC-12 to AC-14)
  - [ ] Proof: Maestro flow, iPhone perf run, playtest at each difficulty (AC-19 to AC-21) · 2026-12-04: `e2e/slam.yaml` written (seed 42), runs once a dev build exists; the iPhone perf run and the playtest are still owed
- [ ] Verify it: `/check verify Slam-In`
- [ ] Test it: `/test Slam-In`

### 11. Shot Clock · in-progress
Every turn has a visible countdown (about 6 seconds). If it runs out, you draw a card and lose your turn.
**Done when:** the clock is always visible, gets more urgent near zero, pauses correctly when the app goes to the background, and applies the draw penalty on timeout.
spec [0010](../specs/0010-shot-clock/index.md) · code in `src/engine/rules/clock.ts`, `src/ui/match/ShotClock.tsx`, `src/match/runner.ts`
- [x] Design it (spec): `/architect shot clock`
- [ ] Build it: `/develop shot clock`
  - [x] Engine: clock slot, timeouts, rule tests, simulation idle (AC-1 to AC-3)
  - [x] Bots hold: longest think test, arenas with the clock pinned, zero timeouts (AC-4)
  - [x] Play it, plain: timeout path, closing open choices, late timer yield, plain ring and bar, callouts, relaxed clock, pause, result line, breadcrumb (AC-5 to AC-10, AC-12, AC-14, AC-15)
  - [x] Feel: urgency color, stroke and pulse, 3 2 1 digits, spoken warning, Reduce Motion, tokens (AC-11, AC-13)
  - [ ] Proof: Maestro flow, iPhone perf run, playtest with VoiceOver (AC-16 to AC-18)
- [ ] Verify it: `/check verify shot clock`
- [x] Test it: `/test shot clock` · 2026-12-05: 932 of 932 tests passing outside the arena (1 skipped), `pnpm check` clean; gap test for a timeout run by a late tap (AC-15) caught a breadcrumb that read a stall as on time, fixed in `runner.ts`. AC-16 to AC-18 stay manual for `/check verify`

### 12. Hot Potato Bomb · in-progress
A ticking bomb card enters play and passes between players. Whoever holds it when it blows draws 4.
**Done when:** the bomb's timer and current holder are always obvious; passing works by the engine's rules; and the blast plays a big moment of feedback.
spec [0011](../specs/0011-hot-potato-bomb/index.md) · code in `src/engine/rules/bomb.ts`, `src/bots/policy.ts`, `src/bots/tuning.ts`, `src/match/runner.ts`, `src/ui/PlayerChip.tsx`, `src/ui/match/BombToken.tsx`, `src/ui/match/Callouts.tsx`, `src/render/table/Hand.tsx`, `src/render/table/bombSpot.ts`, `src/render/effects/BombFlight.tsx`, `src/render/effects/BombBlast.tsx`
- [x] Design it (spec): `/architect hot potato bomb`
- [ ] Build it: `/develop hot potato bomb`
  - [x] Engine: light, pass, keep, blast, view fuse, rule tests, simulation (AC-1 to AC-3)
  - [x] Bots: bomb terms, think first while holding, hurry at a low fuse, arenas with the bomb pinned, bomb arena target (AC-4, AC-5)
  - [x] Play it, plain: beats, blast beside play, drag hold, relaxed fuse, pause, plain token and digits, callouts and spoken lines, Blasts line (AC-6 to AC-10, AC-13, AC-15)
  - [x] Feel: burning fuse and flight, urgent pulse, heat glow, blast burst, flash and shake, Reduce Motion, tokens (AC-11, AC-12, AC-14)
  - [ ] Proof: Maestro flow, iPhone perf run, playtest with VoiceOver (AC-16 to AC-18)
- [ ] Verify it: `/check verify hot potato bomb`
- [ ] Test it: `/test hot potato bomb`

## Release 3: Feel & onboarding

### 13. Sound, music & haptics · in-progress
Punchy sound effects for every action, a neon arcade music loop, and haptic feedback tuned to big moments (chains, slams, the bomb, BLITZ!).
**Done when:** every key action has sound and haptics; audio respects the silent switch and settings; and nothing stutters during play.
spec [0012](../specs/0012-sound-music-haptics/index.md) · code in `src/services/audio/`, `src/services/haptics.ts`, `src/stores/settingsStore.ts`, `src/ui/gallery/AudioPanel.tsx`, `src/match/feedback/`, `src/ui/pressCue.ts`, `assets/sounds/`
- [x] Design it (spec): `/architect sound, music & haptics`
- [ ] Build it: `/develop sound, music & haptics`
  - [ ] Foundations: native installs, prefs store on MMKV, audio engine with both backends, haptics service, CC0 SFX with credits, dev audio panel, EAS dev build (AC-1, AC-6, AC-11, AC-15, AC-16, AC-18, AC-19). Code landed 2026-12-05; only the EAS dev build is left, held until the Music slice adds `modules/other-audio` so one build covers every native piece
  - [x] SFX and haptics in the match: cue map, on the beat director, chain pitch, bot mix, countdowns, fuse loop, UI cues, shortlist approved by ear (AC-2 to AC-5, AC-7, AC-8, AC-17). Code landed 2026-12-05; the in house synth set was approved by ear 2026-12-05 (may be retuned later)
  - [x] Music: iOS other audio module, menu and match loops, crossfade, match end stingers, ducking, screen reader gain, lifecycle (AC-9, AC-10, AC-12 to AC-14) · 2026-12-05: code and tests landed, with in house CC0 loops from `scripts/synth-music.py`. The Swift module compile, the by ear loop seam check and the ducking feel wait on the EAS dev build
  - [ ] Proof: iPhone perf run, Maestro audio flow, playtest in Expo Go and on a dev build (AC-20 to AC-22) · 2026-12-05: `e2e/audio.yaml` written and syntax checked. The Expo Go perf run and playtest checked out on the iPhone the same day. Owed on the new MacBook: the EAS dev build (held to save the free quota), its perf run, `maestro test e2e/audio.yaml` and the dev build playtest
- [ ] Verify it: `/check verify sound, music & haptics`
- [ ] Test it: `/test sound, music & haptics`

### 14. Tutorial · in-progress
A short guided first match that teaches the basics, then chains, Slam-In, the clock and the bomb, one at a time.
**Done when:** a new player finishes the tutorial in under 3 minutes, can replay it from settings, and the first real match starts right after.
spec [0013](../specs/0013-tutorial/index.md) (the Settings replay row is built by #15) · code in `src/match/tutorial/`, `src/ui/tutorial/`, `src/app/tutorial.tsx`, `src/stores/tutorialStore.ts`, `src/stores/coachStore.ts`
- [x] Design it (spec): `/architect tutorial`
- [x] Build it: `/develop tutorial`
  - [x] Engine and runner: `deal`, scripted bots, `drill` sessions, `hold` (AC-1 to AC-3a)
  - [x] Basics on your iPhone, plain: director, gate, progress store, `/tutorial` route, bubble, Play routing, old tests kept green (AC-4 to AC-6, AC-9 to AC-12, AC-20) · 2026-12-06: built and proven headless, and checked on your iPhone in Expo Go. Basics runs color, Wild (any color), draw, number, BLITZ!, last card (approved 2026-12-06: the Wild must precede the draw, and the number match follows it so you never hold 1 card before the BLITZ! lesson). The Maestro skip subflow runs at each flow's start, not after Play, since Skip starts the Easy 3 seat match
  - [x] Spotlight, Skip and leave: tokens, dim cutout, skip confirm, pause variant, breadcrumbs (AC-8, AC-13, AC-14, AC-18)
  - [x] Twist drills, replay and the ending: chains, slam, clock, bomb, retries, screen reader, `tutorial.step` cue, How to play list, headless suite with the 160 s budget (AC-7, AC-12, AC-15 to AC-17, AC-19) · 2026-12-06: built and proven headless and in Jest; all five drills total about 148 s nominal. Checked on your iPhone in Expo Go (the Freeze aim fix and the How to play replay included)
  - [x] Proof: Maestro flows, iPhone perf run, new player playtest, copy approval (AC-21 to AC-23) · 2026-12-06: `e2e/tutorial.yaml` and `e2e/tutorial-replay.yaml` written; the iPhone perf run, playtest and coach copy confirmed by you in Expo Go. The Impeccable critique waits for the new Mac's iOS simulator, and both Maestro flows run once a dev build exists
- [ ] Verify it: `/check verify tutorial`
- [x] Test it: `/test tutorial` · 2026-12-06: 1415 of 1415 tests passing outside the arena (1 skipped), `pnpm check` clean; gap pass added a unit suite for the gate (AC-6), the first run ending and resume in the route (AC-12, AC-14), `announce` (AC-16) and the dev reset (AC-10)

### 15. Settings · in-progress
Sound, music and haptics toggles, a replay tutorial option (a row opening `/tutorial?replay=1`, from spec 0013), and links to the privacy policy and terms.
**Done when:** every setting persists across app restarts and takes effect immediately.
spec [0014](../specs/0014-settings/index.md) (the Privacy and Terms rows stay hidden until #19 sets their URLs) · code in `src/app/settings.tsx`, `src/ui/settings/`, `src/ui/Toggle.tsx`, `src/ui/navigation.ts`, `src/services/legal.ts`, `src/services/appInfo.ts`, `src/stores/setupStore.ts`, `e2e/settings.yaml`
- [x] Design it (spec): `/architect settings`
- [x] Build it: `/develop settings`
  - [x] Settings you can use: Home gear, `/settings` sheet, neon Toggle, audio rows, How to play, shared `goHome` (AC-1 to AC-5)
  - [x] Remembered setup: persist `setupStore` with per field sanitize, test reset helper, restart tests (AC-8)
  - [x] About group: hidden legal rows with the in app browser, version line (AC-6, AC-7)
  - [x] Proof: Jest, `e2e/settings.yaml`, iPhone check in Expo Go; the on device restart check waits for the dev build (AC-9) · 2026-12-06: Jest written (1481 of 1482 passing outside the arena, 1 skipped), `e2e/settings.yaml` passes `maestro check-syntax`; the skip tutorial subflow now taps the setup back to its defaults; the iPhone check in Expo Go confirmed by you. The on device restart check and the Maestro run wait for the dev build (spec 0014 Follow-up)
- [ ] Verify it: `/check verify settings`
- [x] Test it: `/test settings` · 2026-12-06: 1484 of 1485 tests passing outside the arena (1 skipped), `pnpm check` clean; gap pass added a unit suite for the shared `goHome` close rule (AC-2). Every other automatable AC was already locked in by the Proof slice

## Release 4: Progression

### 16. Profile, XP & unlocks · in-progress
Earn XP from matches, level up, and unlock characters and cosmetics (card backs, table themes). Saved on the device.
**Done when:** XP and level survive restarts; unlocks show clearly on level up; and the progression curve keeps the first hour rewarding.
spec [0015](../specs/0015-profile-xp-unlocks/index.md) (art direction locked in `art-concepts.html` beside it) · code in `src/match/progression.ts`, `src/stores/profileStore.ts`, `src/match/runner.ts` (award, pool), `src/ui/progress/`, `src/ui/home/LevelBadge.tsx`, `src/ui/profile/`, `src/app/profile.tsx`, `assets/art/` (sources in `src/`), `scripts/bake-art.mjs`
- [x] Design it (spec): `/architect profile, XP & unlocks`
- [ ] Build it: `/develop profile, XP & unlocks`
  - [x] Progression loop, plain: progression module, profile store, runner award with the saved pool, plain result XP and unlock cards, Home level badge, locked characters, dev reset (AC-1 to AC-6, AC-8, AC-10, AC-13, AC-18, AC-19)
  - [x] Tutorial reward: first run grant, the bar and the Glitch card on the last done card (AC-7)
  - [x] Profile screen and locker: `/profile`, track, locker with the mini table preview, stats, composed theme (AC-11, AC-12, AC-14) · 2026-12-06: built and proven in Jest (`src/ui/profile/__tests__/profile.test.tsx`); `looks.cardBack` and `looks.table` replace `themes`, with placeholder colors from the concept sheet for the six new items (tokens, DESIGN.md, drift and contrast tests updated now). The iPhone check in Expo Go is yours
  - [x] Illustrated art: SVG sources, `pnpm bake:art`, tokens and DESIGN.md, iPhone sign off on all six (AC-14, AC-15) · 2026-12-06: the six pieces are baked from `assets/art/src/` (deterministic, 41 s, 3.6 MB) and drawn by `CardBack`, `TableBackground` and the locker, proven in Jest (`src/render/effects/__tests__/lookArt.test.tsx`). The backs use an even odd margin instead of a clipPath, since resvg 2.6 panics on those clipped layers. Rooftop's `bgCenter` is now the floor color, and the contrast test also checks each table's center. Your iPhone sign off on all six is still owed
  - [ ] Feel and proof: animated reveal, cues and haptic, Reduce Motion, curve simulation, Deep Tide perf run, Maestro flow, Impeccable critique (AC-8, AC-9, AC-16, AC-17, AC-20) · 2026-12-07: the reveal (`src/ui/progress/reveal.ts`, `useAwardReveal.ts`), the `progress.levelUp` and `progress.unlock` cues, the success haptic, Reduce Motion and the announcement are built and proven in Jest (`src/ui/progress/__tests__/reveal.test.tsx`). The curve suite (`src/match/__tests__/arenaCurve.test.ts`) missed AC-17 (level 9 in 21 to 35 min), so the curve was retuned with your approval to `40 + 200(n − 2) + 60(n − 2)(n − 3)` (`CURVE` in `progression.ts`); all 12 simulated players now land in the windows; spec 0015 AC-2 now records it. `e2e/profile.yaml` written and syntax checked. Dev tools gained Level down / Level up (`setLevelForDev`, AC-19). 2026-12-07: your iPhone check passed. Owed: the Deep Tide perf run, the Maestro run (dev build) and the Impeccable critique (simulator)
- [ ] Verify it: `/check verify profile, XP & unlocks` · 2026-12-07: command steps and the Expo Go steps on your iPhone pass (`verify.md`); the restart, Sentry breadcrumb and dev build steps wait on #20's dev build. A fresh model review also ran (`docs/reviews/2026-12-07-feat-profile-xp-unlocks.md`, Approve with nits, all four fixed); merged in PR #9
- [x] Test it: `/test profile, XP & unlocks` · 2026-12-07: 1642 of 1643 tests passing outside the arena (1 skipped), `pnpm check` clean; gap pass added a unit suite for the progression words (`words.ts`: the multiplier tier from the award, the badge and to next labels, the announcement, every track item named). AC-1, AC-16, AC-18 and AC-20 stay manual for `/check verify` on a dev build

## Release 5: Launch

### 20. Build & release pipeline · in-progress
Signed builds, internal testing tracks, over the air updates, and versioning for iOS and Android.
**Done when:** one command produces store ready builds for both platforms, and testers can install a build in minutes.
Moved first in Release 5 (replan 2026-12-07, your call): #5 and #7 to #16 are built, and their last proof (Maestro runs, restart checks, dev build perf runs, the held EAS dev build from spec 0012) waits on a dev build this feature makes. Keep it within the free EAS tier. Carries the deferred Android checks: the 60fps stress scene on a ~2021 mid range Android (spec 0003 Follow-up) and the render spike's Android check (spec 0001). Also carries the first run of the match table's Maestro flow `e2e/match.yaml` (spec 0004).
spec [0016](../specs/0016-build-release-pipeline/index.md) (stages 1 to 4 are free and run now on the new Mac; store builds wait for the Apple Developer account, OTA for launch, Android for a device or the Play account)
- [x] Design it (spec): `/architect build & release pipeline`
- [ ] Build it: `/develop build & release pipeline`
  - [ ] Identity, new Mac and local builds: `com.blitzdeck.game`, `setup:check`, dev and e2e simulator builds, freshness records and `devbuild:status` (AC-1 to AC-6)
  - [ ] E2e runner and smoke run: flow fixes, `pnpm e2e:ios`, `e2e/match.yaml` passing on the new Mac (AC-7 to AC-9)
  - [ ] CI: GitHub Actions checks and full Jest on every pull request and push to `main` (AC-10)
  - [ ] Store builds and OTA: `pnpm release` to TestFlight, iPhone dev build, then `expo-updates` at launch (AC-11 to AC-14) · waits on the Apple Developer account
  - [ ] Android: Play internal track and the mid range perf gate (AC-15) · waits on a device or the Play account
- [ ] Verify it: `/check verify build & release pipeline`
- [ ] Test it: `/test build & release pipeline`

### 17. Analytics & crash reporting · in-progress
Track sessions, match length, win rates, twist usage and tutorial drop off, and report crashes.
**Done when:** key events show up in a dashboard; crashes arrive with readable stack traces; and tracking respects consent rules.
code in `src/services/analytics.ts`, `src/stores/privacyStore.ts`, `src/ui/privacy/` · spec [0017](../specs/0017-analytics-consent/index.md) (PostHog EU, off until a yes; most of it is checkable in Expo Go now, only the Maestro runs and the `Info.plist` check wait for #20's builds; UMP and ATT moved to #18)
- [x] Design it (spec): `/architect analytics & crash reporting`
- [ ] Build it: `/develop analytics & crash reporting`
  - [x] Consent and crash switch: privacy record, analytics service and lint rule, Sentry gate, consent card, Settings Privacy group, Maestro subflow and `e2e/consent.yaml` (AC-1 to AC-7, AC-13 to AC-15) · 2026-12-08: built and proven in Jest; the Maestro runs wait for a dev build. Two changes to settle in spec 0017 with `/architect`: the PostHog client is created only after a yes (your call, because SDK 5.0.2 fetches its remote config even while opted out), and since `reset()` keeps the event queue, a "no" empties it (`analyticsQueue.test.ts`, run against the real SDK)
  - [ ] First real data: your PostHog EU account (a production org and a test org, one project each), keys, `start:go:analytics`, match events, then the Expo Go proof (AC-8, AC-12, AC-17, AC-19) · 2026-12-08: keys per variant, `start:go:analytics` and the match events are built and proven in Jest (`runnerAnalytics.test.ts`). Owed: the AC-19 Expo Go run on your iPhone, and connecting the PostHog MCP (it needs authorizing in your claude.ai connector settings)
  - [x] Funnels and extras: tutorial, progression, settings, picker and screen events (AC-9 to AC-11) · 2026-12-08: built and proven in Jest
  - [ ] Dashboard and checks: "Blitz Deck health" through the PostHog MCP, the IP discard check, the no tracking check (AC-16 to AC-18) · the `Info.plist` part waits on #20 · 2026-12-08: the AC-18 check of `package.json`, `app.config.ts` and the new packages found nothing. The dashboard and the country check wait for the PostHog MCP
- [ ] Verify it: `/check verify analytics & crash reporting`
- [ ] Test it: `/test analytics & crash reporting`

### 18. Ads & remove ads purchase · GA · in-progress
Between-match and optional rewarded ads (for example a bonus XP reward), plus a one time purchase that removes ads and can be restored.
**Done when:** ads never interrupt a match; the purchase removes ads immediately and restores on reinstall; and the store's rules for ads and purchases are met.
code in `src/services/ads.ts`, `src/services/purchases.ts`, `src/stores/adStore.ts`, `src/stores/purchaseStore.ts`, `src/ui/ads/` · spec [0018](../specs/0018-ads-remove-ads-purchase/index.md) (AdMob with Google's UMP form, no ATT, `expo-iap` for a $2.99 Remove ads, fake ads and store in Expo Go; real ads and purchases wait for #20's builds and the paid store accounts)
- [x] Design it (spec): `/architect ads & remove ads purchase`
- [ ] Build it: `/develop ads & remove ads purchase`
  - [x] Ad pacing and the reward with fake ads: stores, sessions, ads service, `/dev/ads`, double XP (AC-1, AC-2, AC-4 to AC-6, AC-14, AC-15, AC-17) · 2026-12-09: built and proven in Jest, including the contract suite on both the fake and native adapters
  - [ ] Remove ads with the fake store, events and the Expo Go proof (AC-7 to AC-11, AC-13, AC-19) · 2026-12-09: built and proven in Jest. Owed: the AC-19 Expo Go run on your iPhone (seed with `/dev/ads` first)
  - [ ] Real AdMob, UMP and `expo-iap`, plus your free AdMob account (AC-3, AC-12, AC-16, AC-21 part) · 2026-12-09: native adapters, plugin config, SKAdNetwork list and the config test are built; every variant runs Google's sample IDs. Owed: your free AdMob account (app, two units, privacy messages), then paste the production IDs into `app.config.ts`
  - [ ] Maestro, the dev build proof and launch readiness (AC-18, AC-20, AC-21) · waits on #20 and the paid store accounts · 2026-12-09: `e2e/ads.yaml` is written and passes `maestro check-syntax`; running it waits for the e2e build
- [ ] Verify it: `/check verify ads & remove ads purchase`
- [ ] Test it: `/test ads & remove ads purchase`
- [ ] Review it (fresh model): `/check review ads & remove ads purchase`
- [ ] Document it: `/document`

### 19. Store listing & legal
Privacy policy, terms, age rating questionnaires, app icon, screenshots and store descriptions for both stores.
**Done when:** both store listings are complete and the privacy disclosures match what analytics and ads actually collect.
- [ ] Build it: `/develop store listing & legal`

## Deferred
Out of scope for the current build pass, kept so the plan stays honest.
- **Resume after app kill**: save the paused match to MMKV (spec 0001 rule 7) once a dev build runs on a device (#20); until then matches live in memory only · from spec 0004
- **Online multiplayer**: real time rooms with friends and matchmaking · needs a decision · GA
- **Accessibility pack**: colorblind safe card symbols, adjustable shot clock, reduced motion · needs a decision
- **Rule Shifts mode**: modifier cards that change the rules mid match · needs a decision
- **Cosmetics shop**: buy card backs, table themes and characters · needs a decision · GA
- **Daily challenges & leaderboards** · needs a decision
- **Multiple languages** · needs a decision

## Legend

**The decision box.** Every feature carries exactly one, the sub-task whose label ends with `(spec)`. Its wording varies (`Design it (spec)` normally, `Decide the stack (spec)` on Stack & architecture), so skills locate it by that `(spec)` suffix, never by an exact label. Every other box is an execution box and `/architect` never ticks one.

**Feature lifecycle**: the scope updates as a feature moves; each row is what it shows and who sets it:

| State | Set by | The feature shows |
|---|---|---|
| `planned` · needs a decision | `/scope` | one box: `Design it (spec): /architect <feature>` |
| `in-progress` (designed) | **`/architect` at spec capture** | `Design it` ticked; spec linked; `Build it: /develop <feature>` + **2 to 5 milestones**; the tier's closing boxes (`Verify it` Alpha+, `Test it` Beta+, `Review it` + `Document it` GA); any surfaced follow-up enrolled |
| `in-progress` (building) | `/develop` | milestone sub-boxes tick one by one; code pointer filled |
| `in-progress` (verified) | `/check verify` | `Build it` + milestones ticked; `Verify it` ticked |
| `done` | **you, when you decide it is** (any skill sets it when you say so); `/sync` reconciles | boxes you ran ticked, skipped ones marked skipped; the tier's last stage (`Prototype` → after `/develop`; `Alpha` → after `/check verify`; `Beta`/`GA` → after `/test`) is the suggested point to call it done; `/sync` captures conventions |

- **Next step** = the first unticked box (always a command or a tracked milestone).
- **needs a decision** = run `/architect` first; otherwise straight to `/develop` (or `/audit` for standards & tooling). The tag drops once the spec is captured.
- **Atomic build tasks live in the spec's `## Build plan`, not here**: the scope carries only the milestone rollup.
- **Status** `planned` → `in-progress` → `done`, plus `existing` (pre-workflow) and `dropped` (de-scoped, kept for history).
- **Approach tag** beside a heading (e.g. `· Facade`) overrides the project default for that feature; no tag = inherits it.
- **Workflow tier tag** beside a heading (e.g. `· GA`, `· Prototype`) sets that one feature's rigor above or below the project default; no tag inherits the default. It decides the feature's check boxes and each skill's next suggestion.
- **Workflow** (header line) is the project default, what runs after `/develop`: **Prototype** = nothing (trust develop's own build time self check); **Alpha** = `/check verify`; **Beta** = `/check verify` then `/test`; **GA** = adds a fresh model `/check review` then `/document`. A feature built on an unratified decision (an `Assumed` spec) stays flagged, but that never blocks `done`.
- **Pointer line** (`spec <n> · code in <path>`): the spec link added by `/architect`, the code path by `/develop`.
