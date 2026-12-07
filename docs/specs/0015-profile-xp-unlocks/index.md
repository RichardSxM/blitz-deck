# 0015. Profile, XP and unlocks: a local profile record, a pure XP curve, and illustrated backs and tables baked from SVG

**Date**: 2026-12-06
**Status**: In Progress

## Summary

Every finished match now earns XP (experience points), shown line by line on the result panel, and XP raises your level. Levels 2 to 9 each unlock one item: two characters (Glitch at 2, Aegis at 5), three illustrated card backs and three illustrated table themes. Everything is saved on the phone in one small record, and a new Profile screen (opened from a level badge on Home) shows your level, the unlock track, a locker to equip your look, and your lifetime stats. The art is drawn as SVG (a vector image format) in the repo and baked to PNG images by a script, so it costs nothing per frame.

## Requirements

**User stories**:
- As a new player, I want every match to move a bar forward so that the first hour always has a next reward in sight.
- As a player who just leveled up, I want to see exactly what I unlocked and equip it in one tap so that the reward feels real.
- As a returning player, I want my level, unlocks and look to be exactly as I left them so that my progress feels safe.
- As a player choosing a look, I want to preview a back and a table together before I equip them so that I like the combination before a match.

**Acceptance criteria** (the contract):

*Saving*
- **AC-1**: Profile record. One record under the MMKV key `profile.v1` (version 1), saved through `kvStorage` with the fields in *Data model sketch*. It is sanitized field by field from both `migrate` and `merge`: a broken field falls back to its own default alone, unknown `UnlockId`s are dropped, `equipped` items not in `owned` fall back to the defaults, `fresh` is trimmed to `owned`, and the four starters are always in `owned`. A storage fault never throws to the UI (AGENTS.md rule). XP, `owned` and `equipped` survive a reload of the store from the same storage (Jest, through the memory map backend).
- **AC-2**: Level curve. Level comes from total XP only: `xpToReach(1) = 0` and, for n ≥ 2, `xpToReach(n) = 40 + 200(n − 2) + 60(n − 2)(n − 3)` (so 40, 240, 560, 1000, 1560, 2240, 3040, 3960 for levels 2 to 9). This is the AC-17 retune of 2026-12-07; it replaced `40 + 100(n − 2) + 20(n − 2)(n − 3)` (40, 140, 280, 460, 680, 940, 1240, 1580). `levelOf(xp)` is the highest n with `xpToReach(n) ≤ xp`. There is no cap: the same formula keeps going past level 9. `progressOf(xp)` gives `{ level, into, needed }` (XP into this level, XP this level needs).

*Earning*
- **AC-3**: Match XP. A finished match (engine `matchOver`, any reason: `out`, `matchCap` or `turnCap`) that is not a drill session awards, in this order:
  - **Finished**: 40.
  - **Place**: 20 for each rival who finished in a worse place than you (a shared place beats nobody).
  - **Win**: 30 when your place is 1 (a shared 1st included).
  - **Chains** (Blitz only): 5 for each chain play, at most 25.
  - **Slams** (Blitz only): 10 for each winning slam, at most 30.
  - **Powers** (Blitz only): 10 for each power you fired, at most 20.
  - Then the subtotal is multiplied by the difficulty: Easy 1.0, Normal 1.25, Hard 1.5, rounded to the nearest whole number (halves round up). The breakdown lists only lines with a value above 0, then the multiplier line (Normal and Hard only), then the total.
- **AC-4**: No XP otherwise. Leaving a match early (Home from pause, a restart, or an app kill before `matchOver`), a drill session, and any tutorial replay award nothing. Each match session awards at most once (a guard on the runner session); a Rematch is a new session and awards again.
- **AC-5**: Lifetime stats. The same write that adds the XP also adds: `matches` + 1; `wins` + 1 when your place is 1; `bestChain` = the larger of itself and your `longestChain`; `slams` and `powersFired` + your counts; and, when you win a Blitz match, `winsByCharacter[your resolved character]` + 1. Classic wins count in `wins` only.
- **AC-6**: Unlock track. Reaching a level adds that level's items (the *Unlock track* table) to `owned` and to `fresh` in the same write. A match that crosses several levels adds every crossed level's items. `owned` never shrinks, and nothing moves when the track is retuned later.
- **AC-7**: Tutorial reward. On a first run, when the bomb drill finishes, the tutorial director calls a new `onFirstRunComplete` dep (wired by the tutorial screen, never by a component mount), which calls `awardTutorial`: the profile gains exactly 40 XP once (`tutorialRewarded` set in the same write), which reaches level 2 and unlocks Glitch. The `AwardResult` is kept in `coachStore` (`tutorialAward`) for the done card to render. The last drill done card ("You're ready. Let's play for real!") shows the XP bar filling to level 2 and the Glitch unlock card with **Use Glitch** (testID `unlock-use`, sets the setup character to `glitch`) before Next; showing the card removes Glitch from `fresh`. Skipping the tutorial and replays grant nothing (replays never reach `onFirstRunComplete`, and `tutorialRewarded` guards anyway). There is no backfill for devices that finished the tutorial before this feature: any first finished match reaches level 2.

*Showing it*
- **AC-8**: Result panel XP. Below the stats, the result panel (spec 0004 AC-13) shows the AC-3 lines ticking in one by one, then **+N XP**, then the XP bar animating from the old total to the new one with "Level L" and "N XP to level L + 1". For each level gained, the bar fills, bursts, shows "Level N!", then refills; the unlock cards then show one at a time (testID `unlock-card`, Next `unlock-next`), each with **Equip** (`unlock-equip`, backs and tables, applies at once through the theme) or **Use** (`unlock-use`, characters: sets the setup store's character, and the runner reads the setup character again at every Rematch, so the new character plays from the very next match). Showing an unlock card removes its item from `fresh` (`markSeen`). Rematch and Home stay live the whole time and simply close the reveal. With Reduce Motion, the lines, total and bar appear in their final state with no tick or fill, and the cards still come one at a time. A screen reader hears one announcement: "Plus N XP. Level L." plus "Unlocked X." for each item.
- **AC-9**: Sound and haptics. Two new cues, `progress.levelUp` (on each "Level N!") and `progress.unlock` (on each unlock card), synthesized in `scripts/synth-sfx.py` and credited in `assets/sounds/CREDITS.md`, go through the cue map (spec 0012) so they follow the sound settings. The level up also plays the success haptic, which follows the haptics setting.
- **AC-10**: Home badge. A round level badge sits top left inside the safe area, mirroring the settings gear (testID `profile-button`, role `button`, label "Level L, N of M XP to the next level, open profile", where N is XP into the level and M is XP the level needs). It shows the level number inside a thin XP ring. While `fresh` is not empty it carries a NEW dot (not color alone: a dot plus "new unlocks" added to the label). A tap opens `/profile`.
- **AC-11**: Profile screen. `/profile` is a full screen stack route (fade, like the others) with a back button (testID `profile-back`) using the shared `goHome` rule (spec 0014). Its sections, top to bottom:
  1. **Level**: a big badge, the XP bar (role `progressbar` with its value) and "N XP to level L + 1".
  2. **Unlock track**: levels 1 to 9, each marked got, next or later, with the item names. Past level 9 it reads "Everything unlocked. Your level keeps counting."
  3. **Locker** (AC-12).
  4. **Stats**: matches, wins, win rate (wins ÷ matches, rounded to the nearest whole percent, "None yet" at 0 matches), best chain, slams, powers fired, and wins per character (all four characters, locked ones included).
- **AC-12**: Locker. A mini table at the top shows the current table with a fan of the current back and one face card. Below it come two rows: **Card backs** (4 items) and **Tables** (4 items). Tapping an owned item previews it on the mini table (one preview slot per row). **Equip** (`locker-equip`) saves both previewed slots at once, and it is disabled while both previews match what is already equipped. A locked item is dimmed, shows "Level N" and a lock icon, has `accessibilityState.disabled`, and can't be previewed or equipped. Owned items in `fresh` show a NEW badge, and closing `/profile` removes the shown backs and tables from `fresh`. Every tile has a testID (`locker-<id>`) and role `button`.
- **AC-13**: Characters. In the character picker (spec 0008 AC-10), a locked character row is dimmed with "Level N", disabled and not selectable. **Random** draws only from owned characters. A saved pick that is not owned plays as Random everywhere (the Home tile, the picker's checked row, the `/match` param, and the runner itself, which applies `playablePick` at each session start so no entry point can pass a locked pick), through one function, `playablePick`. The owned character pool is saved in each session's `setup.pool`, so a match replays from its setup exactly. Owned characters in `fresh` show NEW in the picker, and closing the picker removes them from `fresh`. Bots keep the full roster and their favorites (spec 0008 unchanged).
- **AC-14**: Where looks apply. The equipped card back shows everywhere a card back shows (match table, tutorial table, Home hero fan, locker). The equipped table shows only on the match and tutorial tables; Home, Settings, the picker and Profile keep the `neonGrid` brand background. The default back and table look exactly as they do today and stay drawn in code: a look's `image` is optional, and only the six new items have one.

*Art and proof*
- **AC-15**: Art. The three backs (Circuit, Afterglow, Arcade Token) and three tables (Rooftop, Deep Tide, Copper Lounge) follow the locked concepts in [art-concepts.html](art-concepts.html). Each piece is an SVG source in `assets/art/src/`, and `pnpm bake:art` renders it with `@resvg/resvg-js` (Chakra Petch loaded from `@expo-google-fonts/chakra-petch`) to `assets/art/backs/<id>.png` (with `@2x` and `@3x`) and `assets/art/tables/<id>.png` (with `@2x` and `@3x`). The bake is deterministic, and its outputs are committed. Each item's colors (`body`, `frame`, `logo` for backs; `bg`, `bgCenter`, `grid`, `vignette` for tables) join `tokens.ts` and `docs/DESIGN.md`, with the drift test updated. The contrast test covers each new table. You sign off on each piece on your iPhone.
- **AC-16**: Performance. On the iPhone 11 perf run, the busiest scene (Deep Tide table, Arcade Token backs, 3 rivals with full fans, a 7 card hand, a chain burst) stays within spec 0003's 60fps bar. Table art is drawn once in the retained Skia canvas, and card back images are shared, cached bitmaps.
- **AC-17**: Curve proof. A headless Jest suite (beside the bot arena, skipped while iterating) plays seeded matches with Nova's bot profile standing in for you at seat 0, picking Random from the owned pool (so the pool grows as it unlocks): the first 4 matches at Easy with 2 rivals, then Normal with 3 rivals, all Blitz, rivals at the setup difficulty. It adds the tutorial's 40 XP first. Time is the sum of each match's `matchTimeMs` (active time) plus 5 seconds between matches for the result panel and Rematch. It asserts level 5 or more within 25 minutes, level 7 to 9 at 60 minutes, and level 9 within 80 minutes. A pure test asserts every level from 2 to 9 adds at least one item.
- **AC-18**: Breadcrumbs. Each award leaves one Sentry breadcrumb (category `profile`) with the total, level before and level after, and unlocked ids. Storage faults keep the existing `persist` breadcrumbs.
- **AC-19**: Dev reset. The Home dev tools get **Reset profile** (testID `dev-reset-profile`), which restores the default record, and **Level down** / **Level up** (testIDs `dev-level-down`, `dev-level-up`), which jump the profile to the start of the next level: XP set to that level's threshold, owned set to that level's items (going down takes items back), new items marked NEW, an equipped item no longer owned falls back to the default, stats and the tutorial flag kept. All of them are hidden in the production variant.
- **AC-20**: Critique. Once the new Mac's iOS simulator is available, an Impeccable critique covers `/profile`, the locker and the result panel reveal, and every finding is fixed or explicitly waived.

## Decision

**Chosen option**: one local profile record plus a pure progression module, with the award applied by the match runner at `matchOver`, and illustrated art authored as SVG and baked to PNG by a script.

The runner awards XP exactly once per finished session through `profileStore`, the result panel only renders the stored award, and the look is wired through the existing theme seam.

**Implementation skills**: `react-native-mmkv` (`margelo/react-native-skills`, `.agents/skills/react-native-mmkv/`) · `zustand-persist-state` (`bkjain655/agent-skills`, `.agents/skills/zustand-persist-state/`, only the parts that fit `kvStorage`) · `expo-animation` (`expo/skills`, `.agents/skills/expo-animation/`) · `reanimated-skia-performance` (`andreev-danila/skills`, `.agents/skills/reanimated-skia-performance/`, only what fits Reanimated 4.7 and Skia 2.14) · `react-native-skia` (`tristanmanchester/agent-skills`, `.agents/skills/react-native-skia/`) · `game-ui-ux` (`gamedev-skills/awesome-gamedev-agent-skills`, `.agents/skills/game-ui-ux/`) · `impeccable` (`pbakaus/impeccable`, `.agents/skills/impeccable/`) · `add-haptics` (`khadinakbarlabs/expo-mobile-app-builder`, `.agents/skills/add-haptics/`) · `expo-router` (`expo/skills`, `.agents/skills/expo-router/`) · `resvg` (`yankeeinlondon/rusty-biscuit`, `.agents/skills/resvg/`, written for the Rust crate: use its font and gotcha notes, and the Node binding's own API)

**The calls made here** (each with the runner up):
- **Pure progression code lives in `src/match/progression.ts`**: curve, XP rules, unlock track, `playablePick`. It imports only `@/engine`, so it stays pure and fast to test, and it sits beside the runner that uses it. Runner up: `src/engine/`, which is purer, but the engine is the rules of a match, not meta progress.
- **The award runs in the runner at `matchOver`**, never in the result panel. The runner already owns the session and the final stats, and a component that mounts twice can't double award. Runner up: awarding on the result panel's mount, which is simpler but ties saving to rendering.
- **The numbers**: a last place Easy Classic match gives the smallest award, 40 XP. So level 2 sits at 40, and the tutorial reward is 40. The step to level 3 is 200, and each step after it grows by 120 (200, 320, 440, and so on), which lands level 7 to 9 at an hour of Normal play. AC-17 checks this; the first draft (step 100, growing by 40) was retuned to these numbers on 2026-12-07. Runner up: a doubling (exponential) curve, which stalls players by level 12.
- **Theme split**: `ThemeProvider` takes a composed `Theme` value (`composeTheme(backId, tableId)`) instead of a name. `looks.cardBack` and `looks.table` in `tokens.ts` replace `themes`; `galleryAlt` stays as a gallery only look. The three current callers change together: `src/app/_layout.tsx` (the equipped back with `neonGrid`), `src/ui/gallery/DesignGallery.tsx` (its own composed value) and `src/ui/__tests__/PanelIconBadge.test.tsx`. The match and tutorial screens nest a provider that swaps in the equipped table. Runner up: two separate contexts, which would mean more providers and every reader changing.
- **`/profile` is a full screen route**, not a sheet: it holds four sections and a live preview, too much for a 0.6 sheet detent. Runner up: the Settings style sheet.
- **One back image per item at the `lg` design size** (120 by 168, with `@2x` and `@3x`), scaled down for `md` and `sm`. The concept sheet's hand size strip showed they read at 44 by 62. Runner up: one bake per card size, which triples the assets.
- **The rewarded ad XP bonus (#18) is not built here.** The award result is a list of lines, so #18 can add one more line later without changing the record.

## Feature design

**Data model sketch** (confirmed with you, 2026-12-06):

`ProfileRecord`, saved under MMKV key `profile.v1`, version 1, plain JSON:

| Field | Type | Default | Rule |
|---|---|---|---|
| `xp` | integer ≥ 0 | `0` | Total lifetime XP. Never decreases (dev reset aside). |
| `owned` | `UnlockId[]`, unique | the 4 starters | Only grows. Always holds the starters. |
| `equipped.cardBack` | `CardBackId` | `blitz` | Must be in `owned`, else `blitz`. |
| `equipped.table` | `TableThemeId` | `neonGrid` | Must be in `owned`, else `neonGrid`. |
| `fresh` | `UnlockId[]` | `[]` | Owned items not yet looked at (they show NEW). A subset of `owned`. |
| `tutorialRewarded` | boolean | `false` | Set once, in the same write as the tutorial XP. |
| `stats.matches` | integer | `0` | Finished matches, Time's up included. |
| `stats.wins` | integer | `0` | Place 1, shared included. |
| `stats.bestChain` | integer | `0` | Max of your `longestChain`. |
| `stats.slams` | integer | `0` | Sum of your winning slams. |
| `stats.powersFired` | integer | `0` | Sum of your fires. |
| `stats.winsByCharacter` | `Record<CharacterId, number>` | all `0` | Your resolved character when you won a Blitz match. |

Types (in `src/match/progression.ts`):
- `CardBackId = 'blitz' | 'circuit' | 'afterglow' | 'arcadeToken'`
- `TableThemeId = 'neonGrid' | 'rooftop' | 'deepTide' | 'copperLounge'`
- `UnlockId = \`character:${CharacterId}\` | \`cardBack:${CardBackId}\` | \`table:${TableThemeId}\``

Derived, never saved: level, XP into the level, XP needed, win rate, and the playable pick.

**Unlock track** (static data, `UNLOCK_TRACK` in `src/match/progression.ts`):

| Level | XP to reach | Unlocks |
|---|---|---|
| 1 | 0 | `character:frostbyte`, `character:ember`, `cardBack:blitz`, `table:neonGrid` (the starters) |
| 2 | 40 | `character:glitch` |
| 3 | 240 | `cardBack:circuit` |
| 4 | 560 | `table:rooftop` |
| 5 | 1000 | `character:aegis` |
| 6 | 1560 | `cardBack:afterglow` |
| 7 | 2240 | `table:deepTide` |
| 8 | 3040 | `cardBack:arcadeToken` |
| 9 | 3960 | `table:copperLounge` |

Player facing names come from `src/ui/theme/tokens.ts` (`names` or a new `looks` block), never from the ids.

**State transitions**:
- **Item**: locked → owned and fresh (on reaching its level) → owned (fresh cleared when its surface closes). Never back to locked.
- **Session award** (runner): `pending` → `awarded` at the first non drill `matchOver`. A session that ends any other way stays `pending` and awards nothing.
- **Result reveal** (UI only, not saved): lines → total → bar (one fill per level gained) → unlock cards one at a time → idle. Rematch or Home leaves it at any step.

**API surface** (in app functions; there is no network):

| Function | Kind | Key inputs | Key outputs | Rules | Key errors |
|---|---|---|---|---|---|
| `xpToReach(level)`, `levelOf(xp)`, `progressOf(xp)` | pure, `src/match/progression.ts` | level ≥ 1, xp ≥ 0 | number, `{ level, into, needed }` | AC-2 formula | a bad input clamps to level 1 or xp 0 |
| `matchXp(input)` | pure | `MatchXpInput` (see Value sourcing) | `{ lines: { key, xp }[], multiplier, total }` | AC-3 | none (counts clamp at 0) |
| `unlocksBetween(fromLevel, toLevel)`, `unlockLevel(id)` | pure | levels, `UnlockId` | `UnlockId[]`, level | AC-6 | an unknown id gives `null` |
| `playablePick(pick, owned)` | pure | `CharacterPick`, `UnlockId[]` | `CharacterPick` | an unowned pick becomes `random` | none |
| `profileStore.awardMatch(input)` | store action, `src/stores/profileStore.ts` | `MatchXpInput` plus `youWon`, `character` | `AwardResult` | one write: xp, stats, owned, fresh | a storage fault is swallowed (AC-1) |
| `profileStore.awardTutorial()` | store action | none | `AwardResult \| null` (null if already rewarded) | AC-7 | same |
| `profileStore.equip(slot, id)` | store action | `'cardBack' \| 'table'`, id | none | ignored when the id is not owned | none |
| `profileStore.markSeen(ids)` | store action | `UnlockId[]` | none | removes the ids from `fresh` | none |
| `profileStore.resetForDev()` | store action | none | none | dev only (AC-19) | none |
| `profileStore.setLevelForDev(level)` | store action | level ≥ 1 | none | dev only (AC-19), via pure `applyDevLevel` | a bad level clamps to 1 |
| `resolveCharacters(seed, mode, character, lineup, pool)` | pure, `src/match/characters.ts` (new last param) | `pool: CharacterId[]` from `setup.pool` | characters by seat | seat 0's random draws from `pool`; bots unchanged | an empty pool falls back to the starters (defensive only: sanitize keeps the starters owned) |
| runner `matchOver` handler | `src/match/runner.ts` | final state, `setup`, `RunnerDeps.profile` | `ResultSummary.award: AwardResult \| null`, set in the same batch that sets `result` | AC-3, AC-4; `null` for drills or when `deps.profile` is null | none |
| `RunnerDeps.profile` | new optional dep | `{ owned(): UnlockId[]; awardMatch(input): AwardResult }` | none | the app passes `profileStore`; tests default to `null` (no award, pool = all characters), so existing runner tests stay untouched | none |
| runner session start | `src/match/runner.ts` | `setup.character`, owned pool | `setup.pool`, resolved characters | applies `playablePick`; reads the setup store's character again at each Rematch (AC-8 Use) | none |
| tutorial director `onFirstRunComplete` | new optional dep, `src/match/tutorial/director.ts` | none | none | called once after a first run's last `finishDrill`; the tutorial screen wires it to `awardTutorial` and stores the result in `coachStore.tutorialAward` | none |
| `/profile` | route, `src/app/profile.tsx` (thin) → `src/ui/profile/` | none | screen | AC-11, AC-12 | none |
| `pnpm bake:art` | script, `scripts/bake-art.mjs` | `assets/art/src/*.svg` | PNGs at 1x, 2x, 3x | deterministic | exits non zero on a parse error or missing font |

`AwardResult = { lines, multiplier, total, xpBefore, xpAfter, levelBefore, levelAfter, unlocked: UnlockId[] }`. It is plain JSON and lives in `matchStore.result.award`.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| `matchXp` | your place | `matchOver` event `result`, the entry with `seat === HUMAN_SEAT` (0) |
| `matchXp` | rivals beaten | count of `event.result` entries whose `place` is greater than yours |
| `matchXp` | win | your place `=== 1` (the same rule as `ResultSummary.youWon`) |
| `matchXp` | chains, slams, powers fired | `event.stats[HUMAN_SEAT]`: `chains` (plays of 2 or more cards), `slams`, `powersFired` |
| `matchXp` | Blitz or Classic | `setup.mode` in the runner |
| `matchXp` | difficulty multiplier | `setup.difficulty` in the runner, mapped by `XP_DIFFICULTY` (decided here) |
| `matchXp` | whether to award at all | `setup.drill === undefined` and the session's award guard is `pending` |
| `awardMatch` | `bestChain` | `event.stats[HUMAN_SEAT].longestChain` |
| `awardMatch` | your resolved character | `setup.characters[0]` for the session (null in Classic) |
| `awardMatch` | items unlocked | `unlocksBetween(levelOf(xpBefore), levelOf(xpAfter))` |
| `awardTutorial` | first run finished | the director's `onFirstRunComplete` call (first runs only); guarded by `tutorialRewarded` |
| Tutorial done card | the bar and the Glitch card | `coachStore.tutorialAward` |
| `resolveCharacters` | the owned pool | `RunnerDeps.profile.owned()`, filtered to `character:*`, read at each session's start and saved in `setup.pool` |
| Result panel | lines, total, bar, unlocks | `matchStore.result.award` |
| Result panel, Home badge, Profile | level, "N XP to level L + 1", ring fill | `progressOf(profileStore.xp)` |
| Home badge | NEW dot | `profileStore.fresh.length > 0` |
| Profile stats | win rate | `stats.wins / stats.matches`, whole percent; "None yet" at 0 |
| Picker, locker, track | "Level N" on a locked item | `unlockLevel(id)` |
| Card back everywhere | image and colors | `equipped.cardBack` → `looks.cardBack[id]` (tokens), plus its baked PNG when `image` is set (none for `blitz`) |
| Match and tutorial table | image and colors | `equipped.table` → `looks.table[id]` (tokens), plus its baked PNG when `image` is set (none for `neonGrid`); `TableBackground` reads the theme outside its Skia canvas and passes props in |
| Reduce Motion | final state reveal | the existing `useMotion()` (spec 0003) |
| Cues and haptic | on or off | the existing settings store via the cue map (spec 0012) |

**Key invariants**:
- `xp` never decreases, and `owned` never shrinks (outside dev reset).
- `equipped.*` and `fresh` are always in `owned`, and the starters are always in `owned`.
- `levelOf(xp)` is monotonic, and every item at a level ≤ `levelOf(xp)` is in `owned` (sanitize repairs any gap).
- One award per finished non drill session. The record is written once per award (XP, stats, owned and fresh together).
- A session's resolved characters depend only on `(seed, setup)`: the owned pool travels in `setup.pool`.
- `src/match/progression.ts` imports only `@/engine` and is pure (no timers, no `Date.now()`, no `Math.random()`).
- The profile record and `AwardResult` are plain JSON (AGENTS.md rule).
- Per frame motion (bar fill, burst) runs in worklets. The store never drives frames.

**Security model**: everything lives on the device for one local player; there are no accounts, network calls or personal data. Editing the saved record on a rooted phone is accepted (single player, nothing to protect). No compliance scope.

**Configuration required**: no new env vars or credentials. One new dev dependency, `@resvg/resvg-js` (install with `npx expo install --dev` or `pnpm add -D`, since it is a Node tool, not an app module). No native code, so no new dev build is needed for this feature.

**Critical test scenarios**:
- Happy path: a Normal, 4 seat Blitz match won with 2 chains, 1 slam and 1 power gives Finished 40, Place 60, Win 30, Chains 10, Slams 10, Powers 10 = 160 × 1.25 = 200 XP. Starting from 0 it crosses levels 2 and 3, unlocking Glitch and Circuit, and the panel shows both cards in turn. Verifies **AC-3**, **AC-6**, **AC-8**.
- Rounding and caps: an Easy, 2 seat Classic loss gives exactly 40. A Hard match with 9 chains caps Chains at 25. A subtotal of 50 at Normal gives 50 × 1.25 = 62.5, which rounds up to 63; 45 gives 56.25, which rounds to 56. Verifies **AC-3**.
- No double award: the result panel mounting twice, or a rerender after `matchOver`, leaves XP unchanged, while a Rematch awards again. Verifies **AC-4**.
- Leaving early: Home from pause mid match leaves the record untouched. Verifies **AC-4**.
- Corrupt record: `{ xp: -5, owned: ['table:moon'], equipped: { cardBack: 'circuit' } }` with Circuit not owned sanitizes to xp 0, the starters only, and `blitz` equipped. Verifies **AC-1**.
- Locked pick: a saved pick of `aegis` at level 3 shows Random on Home and in the picker, and seat 0 draws only Frostbyte, Ember or Glitch over 200 seeds. Bots still play Aegis. Verifies **AC-13**.
- Replay: a session replayed from its saved `setup` (with `pool`) deals the same characters after the profile has since unlocked more. Verifies **AC-13**.
- Tutorial: the first run finishing grants 40 once; Skip grants nothing; a replay grants nothing. Verifies **AC-7**.
- Curve: the headless hour lands level 7 to 9. Verifies **AC-17**.
- Locked item: a locked locker tile ignores taps and reports disabled. Verifies **AC-12**.

## Build plan

Skateboard order: first a plain loop you can play end to end on your iPhone (earn, level, unlock a character, see it), then the screens, then the art, then the feel and the proof.

1. **Progression core, plain.** Write `src/match/progression.ts` (curve, `matchXp`, track, `unlocksBetween`, `unlockLevel`, `playablePick`) with pure tests. Write `src/stores/profileStore.ts` (record, sanitize, `migrate` and `merge`, the actions, a test reset helper). Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-5**, **AC-6**.
2. **Award in the runner.** Add `RunnerDeps.profile` (null in tests) and the session award guard on `Session`; at the first non drill `matchOver`, call `awardMatch`, put the `AwardResult` in `ResultSummary.award` in the same batch as `result`, and leave the breadcrumb. Add the `pool` param to `resolveCharacters`, save it in `setup.pool`, apply `playablePick` at session start, and read the setup character again at Rematch. Satisfies **AC-3**, **AC-4**, **AC-5**, **AC-13**, **AC-18**.
3. **Plain surfaces.** Show the result panel's lines, total and bar text with no animation, and unlock cards with Next, Equip and Use. Add the Home level badge with the NEW dot, the picker's locked rows, `playablePick` on the Home tile and the Play params, and **Reset profile** in the dev tools. Check on the iPhone. Satisfies **AC-8** (static), **AC-10**, **AC-13**, **AC-19**.
4. **Tutorial reward.** Add the director's `onFirstRunComplete` dep, wire it in the tutorial screen to `awardTutorial`, keep the result in `coachStore.tutorialAward`, and show the bar and the Glitch card with Use on the last done card. Satisfies **AC-7**.
5. **Profile screen and locker.** Add the `/profile` route and `src/ui/profile/` (level header, track, locker with the mini table preview, stats), wired to `goHome`. Change `ThemeProvider` to take a composed `Theme` (all three callers), with the back at the root and the table on the match and tutorial screens. Use token color placeholders for the six new items until task 6. Satisfies **AC-11**, **AC-12**, **AC-14**.
6. **Art.** Add `@resvg/resvg-js` (dev), `scripts/bake-art.mjs` and the `bake:art` script. Write the six SVG sources in `assets/art/src/` from [art-concepts.html](art-concepts.html), refined, then bake and commit the PNGs. Add the `looks` tokens and DESIGN.md entries, update the drift and contrast tests, draw the back image in `CardBack` and the table image in `TableBackground` (cover fit: the art fills the screen and crops at the edges, so keep the important art away from the edges for other aspect ratios), and swap out the placeholders. You sign off on each piece on the iPhone. Satisfies **AC-14**, **AC-15**.
7. **Feel.** Add the line ticks, the bar fill and burst on the UI thread (cancelled cleanly when Rematch or Home leaves mid reveal), the unlock card entrance, the Reduce Motion final state, the screen reader announcement, the `progress.levelUp` and `progress.unlock` cues (synth, credits, cue map) and the success haptic. Satisfies **AC-8**, **AC-9**.
8. **Proof.** Write the curve simulation suite (tune the XP constants if it misses, and record any change here). Do the iPhone perf run on Deep Tide, write the Maestro flow `e2e/profile.yaml` (level badge, profile, equip, back), and run the Impeccable critique once the simulator exists. Satisfies **AC-16**, **AC-17**, **AC-20**.

## Consequences

**Positive**:
- Every finished match visibly pays, and the twists pay a little more, which nudges new players toward Blitz.
- XP is the single saved total, so retuning the curve or the track later needs no migration, and owned items are never taken back.
- The shop (deferred) and the rewarded ad bonus (#18) slot in as new `owned` sources and new award lines, with no record change.
- The art has an editable source and costs nothing per frame.

**Negative / tradeoffs**:
- Characters a player sees bots use are locked for them until level 2 or 5. This is a deliberate tease, but it can read as unfair if the reveal is weak.
- `resolveCharacters` gains a param and sessions gain `setup.pool`, so the replay contract grows: a new report replays exactly, while an old report (no `pool`) replays with the full roster, which matches how it was dealt.
- Six illustrated pieces, the reveal and the profile screen are the biggest art and UI load so far, and each piece needs your on device sign off.
- The bundle grows by the baked PNGs: 6 items at 3 densities, about 3 to 6 MB total (the table images are 1170 by 2532 at 3x). Watch it in #20.
- In Expo Go, progress resets on reload (memory storage), so playtesting progression across sessions needs the dev build.

**Neutral**:
- `ThemeProvider` changes from a theme name to a composed `Theme` value. The Design Gallery's `galleryAlt` keeps working by composing its own value.
- One new dev dependency (`@resvg/resvg-js`) and one new script, `pnpm bake:art`, alongside the two synth scripts.
- The tutorial's last drill done card grows a small XP block on first runs only.

## Follow-up

- [ ] AGENTS.md (`/sync`): add the installed `resvg` skill to `## Agent skills` (`yankeeinlondon/rusty-biscuit`, `.agents/skills/resvg/`, Rust focused: use its font and gotcha notes). Add `viberesearch svg-to-png-render` (renders with Chromium, not resvg) and the ClaudSkills resvg SKILL.md (no installable repo) to the `Declined:` line, plus the declined resvg MCP servers (`mcp-svg-render`, `svg-mcp`).
- [ ] AGENTS.md (`/sync`): add `pnpm bake:art` and the `assets/art/src/` rule (edit the SVG, bake again, commit both) next to the synth script note.
- [ ] On device restart proof (XP, owned and equipped survive an app kill) waits for the EAS dev build, the same as spec 0014's AC-9 check. It wasn't picked as a proof step here, and Jest covers the store round trip.
- [ ] #17 Analytics: log `level_up` and `unlock` events from the same award point.
- [ ] #18 Ads: the rewarded "bonus XP" adds an award line through a `grantBonus` action; nothing in the record changes.
- [ ] Deferred Cosmetics shop: purchases add to `owned`; any item sold there needs its own art pass.
- [x] AC-17 curve retune: done 2026-12-07 (your call). `CURVE` in `src/match/progression.ts` is now `{ base: 40, firstStep: 200, growth: 60 }`; AC-2 records the formula and the level 2 to 9 thresholds. `XP_RULES` did not change.

## Rationale

Reasoning and options: see [rationale.md](rationale.md). The locked art direction: [art-concepts.html](art-concepts.html).
