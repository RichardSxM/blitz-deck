# 0006. Home and match setup: inline setup chips with a one tap Play

**Date**: 2026-12-03
**Status**: In Progress

## Summary

This spec replaces the scaffold home screen with the real one: the glowing BLITZ DECK logo over a fan of three cards, two rows of setup chips (Rivals 1, 2 or 3, and Difficulty Easy, Normal or Hard), and a big Play button. Play deals straight away with whatever is lit, so a cold launch reaches a dealt match in one tap, and changing a setting costs only one more. The setup lives in a small in memory store (kept while the app runs, reset on a cold launch), so no new native module and no new dev build are needed. Nothing else goes on the screen until the features behind it exist.

## Context

Feature #7 in the scope promises "launch to a dealt match in two taps or fewer". Today the home screen (`src/app/index.tsx`) is a scaffold placeholder: a wordmark, a Play button that always opens a 4 seat Normal table, and, in dev builds only, three "Play Easy / Normal / Hard" buttons added for the spec 0005 playtest. There is no way for a player to choose the table size or the difficulty, even though the `/match` route already accepts both (`/match?seats=2|3|4&difficulty=easy|normal|hard`, specs 0004 and 0005).

The forces are mostly about speed and first impressions. Blitz Deck is the agency's flagship, so the home screen is the first thing a store reviewer and a new player see, and it has to read as a neon arcade card game at a glance (DESIGN.md, "The Neon Sign Arcade"). At the same time a returning player wants to get back into a match with as little friction as possible, so setup cannot be a gate in front of every match.

There are hard constraints too. The dev machine cannot build SDK 58 locally, so any new native module means a cloud EAS dev build before anything can be tested. No storage library is installed yet (MMKV is planned in spec 0001 but "added just in time"). The import rules say `ui/` never imports `bots/` and never calls the engine's `apply`, and routes in `src/app/` stay thin. Settings (#15), Profile (#16) and Characters (#9) will later want space on this screen, but they do not exist yet.

This spec assumes nothing outside existing specs: the match table (0004), the bot difficulty contract (0005) and the design system (0003) are all in place.

## Requirements

**User stories**:
- As a new player, I want to open the app and be in a match in one tap, so I learn by playing.
- As a returning player, I want to pick how many rivals I face and how hard they are, without a separate setup screen.
- As a player coming back from a match, I want my last setup still selected, so "Home, Play" repeats the same table.

**Acceptance criteria**:
- **AC-1**: Composition. Home shows, top to bottom inside the safe areas: the hero (the BLITZ DECK wordmark with its glow, over a static fan of three cards: Magenta 7, a Prism shown as Cyan, Lime +2; sizes and angles in *Feature design*, *Hero*), the setup (a Rivals chip row, a Difficulty chip row and the difficulty hint line), and a full width Primary Play button at the bottom in thumb reach. In the production variant nothing else is on screen, and it fits without scrolling from 375 × 667 (iPhone SE) up, using `useScale()`. In non production variants the dev block (AC-8) sits below Play inside a `ScrollView`, so the setup and Play stay in the first screen and the dev buttons scroll.
- **AC-2**: Setup chips. The Rivals row offers `1 · 2 · 3`, the Difficulty row offers `Easy · Normal · Hard`. Exactly one chip per row is lit at any time. A cold launch lights Rivals 3 and Normal. Tapping a chip lights it and unlights the others in its row. testIDs: `rivals-1`, `rivals-2`, `rivals-3`, `difficulty-easy`, `difficulty-normal`, `difficulty-hard`. Chips in a row share its width equally (`flex: 1`) and are at least 44 tall, so every hit area is at least 44 × 44. The chip height grows with large text; the label stays on one line and shrinks to no less than 0.8.
- **AC-3**: Difficulty hint. One dim caption (testID `difficulty-hint`) under the Difficulty row shows the line for the lit level and changes as soon as the level changes. Its box always reserves two lines of height, so the chips and Play never move when the line changes. It is a polite live region (`accessibilityLiveRegion="polite"`), so Android announces the new line; on iOS the radio's new state is read and the hint is next in reading order. The copy is in *Feature design*, *Copy*.
- **AC-4**: Play deals. One tap on Play (testID `play-button`) pushes `/match` with `seats` = Rivals + 1 and the lit `difficulty`, and no `seed` (the runner draws the seed and the lineup, as now). From a cold launch, one tap reaches a dealt 4 seat Normal table, and any other setup takes at most three taps (one chip per row, then Play). The scope's "two taps or fewer" holds for the default and for any single change.
- **AC-5**: Session memory. The lit setup survives every way back to home during the same app process: Home on the result panel, Quit on the pause overlay (both return through `router.back()` because Play pushes), and the Android hardware back. iOS has no swipe back on `/match` (it is off in `_layout.tsx`). A deep link straight to `/match` returns home with `router.replace('/')` and the setup is still the one in memory. A cold launch resets it to AC-2's defaults. A deep link to `/match` never changes it. Rematch and Restart inside a match keep that match's own setup (unchanged from spec 0004).
- **AC-6**: One match per press. A burst of taps on Play pushes exactly one `/match`. Play accepts presses again only when home regains focus. If the push throws, the guard resets at once so Play still works.
- **AC-7**: Entrance. On the first home render of the app process, the three cards rise and fan out, then the wordmark lights, finishing within 600 ms, driven on the UI thread (timings in *Feature design*, *Entrance*). The settled frame is identical to the static render. Every later visit to home in that process shows the settled state at once. With Reduce Motion on, the entrance is a single fade of 160 ms. Chips and Play accept taps from the first frame; the entrance never blocks input.
- **AC-8**: Dev tools. In non production variants, the dev block below Play keeps Open design gallery, Open render spike, Send Sentry test error and Throw test crash. The three Play Easy / Normal / Hard buttons are removed. The production variant shows no dev block.
- **AC-9**: Accessibility. The wordmark reports the header role. Each chip row has `accessibilityRole="radiogroup"` and a label ("Rivals", "Difficulty"). Each chip has `accessibilityRole="radio"` and `accessibilityState.checked` equal to whether it is lit. Rival chips carry the labels "1 rival", "2 rivals", "3 rivals"; difficulty chips carry their visible words. Tests assert roles, labels and state, never the platform's spoken string. The hero fan is hidden from screen readers by a wrapper View with `accessibilityElementsHidden` and `importantForAccessibility="no-hide-descendants"` (each `Card` sets its own label, so hiding must happen on the wrapper). Reading order: wordmark, Rivals, Difficulty, hint, Play. Play reports the button role with the label "Play".

## Options considered

### Option 1: Setup inline on home, Play deals at once

The chips sit on the home screen above Play; Play deals with whatever is lit.

**Pros**:
- One tap to a match from launch; the whole setup is visible at a glance.
- No extra screen, sheet or route.

**Cons**:
- The home screen carries a small form, which takes space the hero could use.
- As Characters (#9) and Settings (#15) arrive, the layout has to make room.

### Option 2: Play opens a setup sheet with a Deal button

Home shows only the hero and Play; Play opens a bottom sheet holding the choices and a Deal button.

**Pros**:
- The cleanest, most poster like home screen.
- A natural place to grow the setup later (character pick, house rules).

**Cons**:
- Every match costs two taps, so the scope's bar is met with nothing to spare.
- A sheet adds a modal route and its own motion and dismissal rules.

### Option 3: Quick Play plus Custom

Two buttons: Quick Play deals with the last setup, Custom opens a setup sheet.

**Pros**:
- One tap for regulars, full control for the curious.

**Cons**:
- Two primary actions compete on the first screen a new player sees.
- With session only memory, Quick Play's "last setup" is invisible, so you don't know what you're about to get.

## Decision

**Chosen option**: Option 1: Setup inline on home, Play deals at once.

The home screen shows the hero, two radio chip rows backed by an in memory Zustand store, a difficulty hint, and a full width Primary Play button that pushes `/match` with the derived params.

**Implementation skills**: `expo-router` (`expo/skills`, `.agents/skills/expo-router/`) · `expo-animation` (`expo/skills`, `.agents/skills/expo-animation/`) · `game-ui-ux` (`gamedev-skills/awesome-gamedev-agent-skills`, `.agents/skills/game-ui-ux/`) · `impeccable` (`pbakaus/impeccable`, `.agents/skills/impeccable/`)

Calls made in the design pass (pick, why, runner up):
- **Session memory, not persistence.** A Zustand store with no persist middleware. Why: no native module means no new EAS dev build on a machine that cannot build locally, and Settings (#15) will bring MMKV with a real need. Runner up: MMKV now.
- **Segmented chip rows.** Why: every value visible, one tap each, and they map cleanly to radio semantics. Runner up: preset table cards.
- **Primary Play, not Blitz.** Why: Magenta Blitz styling stays reserved for the BLITZ! call. Runner up: a custom large Primary.
- **No lineup preview.** Why: the runner already draws the lineup and `ui/` cannot import `bots/`; the table's player chips introduce the rivals. Runner up: preview chips through the match layer.
- **A new `ChoiceChips` component in `src/ui/`** (a labeled radio row) rather than reusing `Badge`. Why: Badge is display only; a chip needs press feedback, selected state and radio semantics. Runner up: Buttons in a row with a selected prop.
- **Play guard via a ref reset on focus** (`useFocusEffect` from `expo-router`), living in the route's `onPlay` wrapper in `src/app/index.tsx`, not in `HomeScreen`. Why: simplest way to make a tap burst push once without a timer, and it keeps `HomeScreen` free of router hooks. Runner up: a 500 ms debounce, which can still double push on a slow device.
- **One difficulty label helper.** Move the capitalized level name out of `PauseOverlay`'s `tableLine` into `src/ui/difficulty.ts` (`difficultyLabel`, `difficultyHint`) and have both screens use it. Why: one source for the words "Easy, Normal, Hard". Runner up: a `names.difficulty` token group, heavier than needed for three words with no drift test need.
- **Hero cards as a constant of three CardIds**, looked up from the engine's deck and checked by a test through `cardOf`. Why: the Card view takes a `CardId`, and a test stops the faces drifting if the deck order changes. Runner up: a special hero only card renderer.
- **First visit flag as a module variable** in the home view, not in the store. Why: it is view state for one animation and must reset only on a cold launch, which a module variable does naturally. It is set in a mount effect (so a strict mode double mount still plays the entrance once), and the module exports `resetIntroForTests()`.

## Rationale

The scope's done bar is about taps, and only Option 1 beats it rather than just meeting it: a new player taps once and is playing, which is also the best tutorial until #14 exists. Option 2's cleaner screen is real, but it charges every returning player a second tap forever to win a poster shot, and a sheet brings a modal route and motion rules this skateboard slice does not need. Option 3 solves the regular's problem but puts two primary actions in front of a first time player and, with no persistence, hides what Quick Play will deal.

Session only memory follows from the machine constraint: a native storage module now would block testing on a cloud dev build for a convenience that Settings (#15) will need to build properly anyway. Within a session the store already gives "Home, Play" the same table, which covers the common loop.

The inline form costs hero space, so the hero stays static (baked glow cards, no Skia canvas) and the screen holds nothing else. When Characters (#9) and Settings (#15) land, they will need their own placement decisions; this spec does not reserve space with placeholder buttons, because a dead end on the first screen reads unfinished.

## Feature design

**Data model sketch** (memory only, plain JSON, no persistence):

| Store | Field | Type | Required | Default | Notes |
|---|---|---|---|---|---|
| `setupStore` (`src/stores/setupStore.ts`) | `rivals` | `1 \| 2 \| 3` | yes | `3` | number of bot seats |
| | `difficulty` | `Difficulty` (`'easy' \| 'normal' \| 'hard'`, from `@/bots/types`) | yes | `'normal'` | table difficulty (spec 0005 AC-2) |
| | `setRivals(n)`, `setDifficulty(d)` | actions | | | the only writers; called from the chips; no runtime checks (the types allow only valid values) |

The store follows `matchStore.ts`'s vanilla store plus hook pattern, exports `initialSetupState` (so tests can reset it with `setState(initialSetupState)`), and re-exports the `Difficulty` type. `setupStore` itself may import `@/bots/types` (only `ui/` and `render/` are barred). Code under `src/ui/` imports `Difficulty` from `@/stores/setupStore`, never from `@/bots/types`, or eslint fails.

No relationships. View only state, not stored: `introPlayed` (module variable in the home view, false on a cold launch, set in a mount effect, reset by `resetIntroForTests()`), `pressedRef` (Play guard in the route, reset on focus).

**State transitions**: none beyond "chip pressed sets the field". The intro runs once per process: `introPlayed: false → true` on the first home render, never back.

**API surface** (app internal):

| Surface | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/` (`src/app/index.tsx`) | route, thin | none | renders `HomeScreen` | none | none |
| `HomeScreen` (`src/ui/home/HomeScreen.tsx`) | component | `onPlay(seats, difficulty)` | the screen | none | none |
| Play press | navigation, in the route's `onPlay` wrapper | `rivals`, `difficulty` from the store | `router.push({ pathname: '/match', params: { seats: String(rivals + 1), difficulty } })` | none | ignored while `pressedRef` is set (AC-6); a throw resets `pressedRef` |
| `ChoiceChips<T>` (`src/ui/ChoiceChips.tsx`) | component | `label: string`, `options: { value: T; label: string; accessibilityLabel?: string; testID: string }[]`, `value: T`, `onChange(v: T)` | a radio group row | none | none |
| `resetIntroForTests()` | test hook, exported from the home view module | none | sets `introPlayed` back to false | none | none |
| `useSetupStore` | hook | selector | `rivals`, `difficulty`, the setters | none | none |
| `difficultyLabel(d)`, `difficultyHint(d)` (`src/ui/difficulty.ts`) | pure functions | `Difficulty` | display strings | none | none |

The route passes `onPlay` so navigation stays in `src/app/` and `HomeScreen` stays testable without a router.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Play | `seats` param | derived: store `rivals` + 1 |
| Play | `difficulty` param | store `difficulty` |
| Play | `seed` | none passed; the runner draws it via `src/services/random.ts` (spec 0004) |
| Match start | the rival lineup | the runner's `drawLineup(seed, rivals)` (spec 0005), unchanged |
| Chips render | which chip is lit | store fields |
| Chips render | cold launch defaults | the store's initial state: `3`, `'normal'` (AC-2) |
| Hint | the hint line | `difficultyHint(difficulty)`, copy below |
| Chips render | "Easy", "Normal", "Hard" | `difficultyLabel(difficulty)`, also used by the pause overlay |
| Hero | the three card faces | the `HERO_CARDS` constant (see *Hero*), checked by a test through `cardOf` |
| Hero | card size | `lg` when the window height is 700 or more, `md` below (so the SE gets `md`) |
| Entrance | first visit or not | `introPlayed` module variable |
| Entrance | full or reduced motion, durations, easing | `useMotion()`: `reduced`, and `timing('base')` / `timing('quick')` (see *Entrance*) |
| Chips | lit and unlit colors | lit: `color.card.b.base` (Cyan) at full glow; unlit: `color.ui.surfaceEdge` (Violet Edge) |
| Dev block | shown or hidden | `isProduction` from `src/services/variant.ts`. This replaces the current home's direct read of `Constants`; the existing `expo-constants` mocks in the home tests keep working because `variant.ts` reads the same field |

**Hero** (`HERO_CARDS`, every card `faceUp`, `state="rest"`, testIDs `hero-card-0`, `hero-card-1`, `hero-card-2`):

| Slot | CardId | `cardOf` gives | `chosenColor` | Angle |
|---|---|---|---|---|
| 0 (left) | `12` | Magenta (`'a'`) 7 | none | −8° |
| 1 (center, on top) | `96` | Prism (`wild`) | `'b'` (Cyan) | 0° |
| 2 (right) | `88` | Lime (`'c'`) +2 (`draw2`) | none | +8° |

Color letters follow `names.color` in `tokens.ts`: `a` Magenta, `b` Cyan, `c` Lime, `d` Amber. Neighbouring cards overlap by 40% of the card width, and the outer cards sit 6% of the card height lower than the center one. The fan sits in a wrapper View that is hidden from screen readers (AC-9).

**Entrance** (full motion, total 560 ms): each card rises 24 px (times `useScale()`) and rotates from 0° to its angle while fading in, on `timing('base')` (240 ms, the theme's ease out), starting 0, 80 and 160 ms apart (left, center, right), so the cards settle by 400 ms. Then the wordmark fades its opacity from 0 to 1 on `timing('quick')` (160 ms). The glow radius stays static, so `GameText` needs no animated variant. Reduced motion: the whole hero fades from 0 to 1 on `timing('quick')` (160 ms), with no rise and no rotation. In both cases the settled values equal the static render.

**Copy** (draft from spec 0005's skill dials; you approve it in the spec review):

| Level | Hint |
|---|---|
| Easy | Rivals slip up and forget to call BLITZ! |
| Normal | A fair fight. Rivals watch the next player. |
| Hard | Sharp rivals who track every hand. |

**Layout notes** (for `/develop`, inside DESIGN.md's rules): the hero is the only part that flexes (it takes the upper flexible space, centered); the two chip rows sit in a `Panel` or open on the table background with `space[5]` between rows; the row label is a `GameText` label variant in Lavender Ink; lit chips use the Cyan tube at full glow, unlit chips the Violet Edge tube (tokens in *Value sourcing*); chips reuse `Button`'s press flare (the same worklet, extracted or shared, not a copy), and under Reduce Motion the flare is off; Play sits `space[5]` above the bottom safe area. In non production variants the dev block sits below Play inside the `ScrollView` (AC-1). The background is the table's indigo with the faint grid, the same as the match table. Portrait only.

**Key invariants**:
- Exactly one value per chip row is lit; the store can only hold `rivals ∈ {1, 2, 3}` and a valid `Difficulty`.
- `seats` sent to `/match` is always `rivals + 1`, so it is always 2, 3 or 4.
- Home never writes to the match store and never imports `bots/` at runtime (types only through `stores/`).
- Per frame motion runs in worklets; the store never drives frames.

**Security model**: not applicable. The screen is offline, holds no personal data, and the setup is two values in memory.

**Configuration required**: none. No new env vars, no new dependencies (Zustand is installed).

**Failure and edge cases**:
- Tap burst on Play: one push (AC-6).
- Android hardware back on home: default behavior, leaves the app.
- Font loading: the root layout already holds the splash until fonts load, so the entrance never runs on fallback fonts.
- A render crash on home: Expo Router's default error screen, as today (home has no game state to lose).
- Small screens: everything is sized through `useScale()`; under 700 tall the hero drops to `md` cards; chip labels follow the button rule (one line, shrink to no less than 0.8).
- Large text: chip height grows with the font, labels stay on one line (AC-2); the hint keeps its two line box.

**Critical test scenarios**:
- Happy path: render home, press `play-button`, `onPlay` gets `(4, 'normal')`; press `rivals-1` and `difficulty-hard`, then Play, `onPlay` gets `(2, 'hard')`. Verifies **AC-2**, **AC-4**.
- Session memory: set Rivals 2 and Easy, unmount and render home again, the same chips are lit; `setState(initialSetupState)`, defaults are back. Verifies **AC-5**.
- Failure case: in the route test, press Play three times in one act, exactly one push; make `router.push` throw once, the next press pushes. Verifies **AC-6**.
- Hint: each difficulty shows its line in `difficulty-hint`. Verifies **AC-3**.
- Hero: `HERO_CARDS` through `cardOf` gives Magenta 7, a wild, and Lime draw2. Verifies **AC-1**.
- Accessibility: each row has role radiogroup with its label; each chip has role radio and `checked` matches the store; rival chips carry "1 rival", "2 rivals", "3 rivals"; the wordmark has role header; the hero wrapper hides its descendants. Verifies **AC-9**.
- Variants: the dev block has its four buttons and no `play-easy`, `play-normal`, `play-hard` in development; production shows no dev block. Verifies **AC-1**, **AC-8**.
- Entrance: after `resetIntroForTests()`, with Reduce Motion mocked on, the entrance uses `timing('quick')` only; a second render in the same process starts settled. Verifies **AC-7**.
- Auth/permission: not applicable (no protected data).

## Build plan

Skateboard: task 3 gives you a complete, shippable home; task 4 adds the polish; task 5 proves it on the device.

1. **Setup store.** `src/stores/setupStore.ts` with the fields, defaults and setters above, following `matchStore.ts`'s vanilla store plus hook pattern, exporting `initialSetupState` and re-exporting `Difficulty`. Unit tests for defaults and setters. Satisfies **AC-2**, **AC-5**.
2. **ChoiceChips and difficulty words.** `src/ui/ChoiceChips.tsx` (radiogroup and radio roles with `checked`, equal width chips at least 44 tall, `Button`'s press flare shared rather than copied, off under Reduce Motion, `testID` and optional `accessibilityLabel` per chip) with a Design Gallery entry and component tests. `src/ui/difficulty.ts` with `difficultyLabel` and `difficultyHint`; switch `PauseOverlay`'s `tableLine` to `difficultyLabel`. Satisfies **AC-2**, **AC-3**, **AC-9**.
3. **Home screen.** `src/ui/home/HomeScreen.tsx`: static hero (wordmark plus the hidden `HERO_CARDS` fan, `lg` or `md` by window height, with a test through `cardOf`), the two chip rows, the two line hint, Primary Play, and the dev block in a `ScrollView` without the three difficulty buttons, gated by `isProduction`. Make `src/app/index.tsx` a thin route whose `onPlay` wrapper holds the guard ref, the `useFocusEffect` reset and the `router.push` above. Update `homeRoute.test.tsx` and `homeRouteProduction.test.tsx`: drop the `play-easy`, `play-normal`, `play-hard` checks, keep the `expo-constants` variant mocks (now read through `isProduction`), and drive the chips instead (spec 0005's AC-2 home checks). Satisfies **AC-1**, **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-8**, **AC-9**.
4. **Entrance motion.** The once per process fan in and wordmark fade on the UI thread with the timings in *Entrance*, the Reduce Motion fade, `introPlayed` set in a mount effect with `resetIntroForTests()`, and input live from the first frame. Satisfies **AC-7**.
5. **Device check and flow.** Write `e2e/home.yaml` (launch, pick Rivals 1 and Hard, Play, see the pause line "Hard · 2 players"). Run home on the iPhone dev build: cold launch to a dealt match in one tap, the SE sized layout in a simulator, Home from the result panel keeps the setup. The Maestro flow's first automated run rides with `e2e/match.yaml` under #20. Satisfies **AC-1**, **AC-4**, **AC-5**, **AC-7**.

## Consequences

**Positive**:
- The scope's bar is beaten: one tap from launch, two for any single change.
- No new dependency and no new dev build; the whole feature is JavaScript.
- `ChoiceChips` becomes a reusable part of the design system for Settings (#15) and later setup choices.

**Negative / tradeoffs**:
- The setup forgets itself on every cold launch until Settings (#15) adds persistence. A player who always plays Hard taps it every session.
- The inline form takes space from the hero; adding Characters (#9) or a Settings entry will need a layout decision, possibly moving setup into a sheet then.
- No lineup preview, so you don't know which rivals you'll face until the table deals.

**Neutral**:
- Spec 0005's AC-2 dev buttons are retired; its home route tests are rewritten against the chips.
- `PauseOverlay` now gets its level words from `src/ui/difficulty.ts`.

## Follow-up

- [ ] Settings (#15): persist `setupStore` with MMKV when that feature adds it (persist middleware on the same store, same defaults).
- [ ] Characters (#9) and Settings (#15): decide where their entry points sit on home, and whether the setup moves into a sheet at that point.
- [ ] #20: run `e2e/home.yaml` alongside `e2e/match.yaml` in the first automated Maestro pass.
