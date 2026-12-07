# Verify: Profile, XP and unlocks · spec 0015 · updated 2026-12-07
_Steps derived from spec 0015 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones. Milestones 1 (the plain progression loop), 2 (the tutorial reward) and 3 (the profile screen and locker) so far; later milestones add their steps here._

## UI / manual
- [x] Fresh install (or Home dev tools → **Reset profile**) → the Home badge (top left) shows `1`, no NEW dot; VoiceOver reads "Level 1, 0 of 40 XP to the next level, open profile" → AC-10, AC-19
- [x] Play an Easy, 1 rival Classic match and lose → result panel shows only "Finished +40", no multiplier line, **+40 XP**, "Level 2!", the bar at "Level 2" and "200 XP to level 3", then the Glitch unlock card → AC-3, AC-6, AC-8
- [x] On the Glitch card tap **Use Glitch** → it reads "Playing as Glitch"; tap Rematch in Blitz → you play as Glitch from that very match → AC-8
- [x] Win a Normal, 3 rival Blitz match → lines Finished 40, Place 60, Win 30, plus any Chains, Slams, Powers (capped 25, 30, 20), then "Normal ×1.25", and the total is the subtotal × 1.25 rounded, halves up → AC-3
- [x] Cross two levels in one match → both unlock cards show one at a time, Next moves on, Next on the last closes them; Rematch and Home work at every step → AC-6, AC-8
- [x] Back to Home with unseen unlocks → the badge carries the NEW dot and its label ends "new unlocks"; the badge opens `/profile` (Level section, back button returns Home) → AC-10, AC-11 (partial)
- [x] Open the character picker at level 1 → Glitch and Aegis are dimmed with a lock and "Level 2" / "Level 5", taps do nothing; a NEW badge shows on a freshly unlocked character and is gone after closing the picker → AC-13
- [x] Save Aegis as your pick (an older build, or own it then **Reset profile**) → Home shows Random, Play sends `character=random`, and you never play as a locked character → AC-13
- [x] Pause mid match → Home, or Restart → XP and `stats.matches` unchanged → AC-4
- [x] Finish a tutorial drill → no XP block on any drill result → AC-4
- [ ] Kill and relaunch the app on a dev build → level, owned items and equipped look are the same → AC-1
- [ ] After a match, Sentry shows one `profile` breadcrumb with total, levelBefore, levelAfter, unlocked → AC-18
- [x] On a fresh install (or Home dev tools → **Reset profile**, then the design gallery's **Reset tutorial**), play the first run through the bomb drill → the last done card ("You're ready. Let's play for real!") shows **+40 XP**, "Level 2!", the bar at "Level 2" and "200 XP to level 3", and the Glitch card with **Use Glitch** above Next → AC-7
- [x] On that card tap **Use Glitch**, then Next → the first real match deals you Glitch; back on Home the badge reads `2` with no NEW dot (the card already showed Glitch) → AC-7
- [x] Skip the tutorial from a fresh profile → no XP, the badge stays at `1` → AC-7
- [x] Replay the bomb drill from the drill list after a first run → no XP block on its end, XP unchanged → AC-7
- [x] Run the first run again after it was rewarded (the design gallery's **Reset tutorial** only, profile kept) → the last done card shows no XP block and XP stays the same → AC-7
- [x] Tap the Home level badge → `/profile` fades in: Level (big ring badge with your level, the XP bar, "N XP to level L + 1"), Unlock track, Locker, Stats, top to bottom; the back button returns Home → AC-11
- [x] At level 3, the track shows levels 1 to 3 as "Got", level 4 as "Next" (outlined) with "Rooftop", 5 to 9 as "Later" with their item names; VoiceOver reads a row as "Level 4, Next: Rooftop" → AC-11
- [x] Reach level 9 or more (dev tools, or play) → every track row reads "Got" and "Everything unlocked. Your level keeps counting." shows under it → AC-11
- [x] With 0 matches, Win rate reads "None yet"; after 3 matches with 1 win it reads "33%"; Wins by character lists Frostbyte, Ember, Glitch and Aegis, locked ones too → AC-11
- [x] In the locker at level 1, Equip reads "Equipped" and is disabled; Circuit, Afterglow, Arcade Token, Rooftop, Deep Tide and Copper Lounge are dimmed with a lock and their level, and tapping them changes nothing → AC-12
- [x] Own Circuit and Rooftop (level 4) → tap Circuit, then Rooftop → the mini table turns Rooftop with a fan of Circuit backs and one face card; Equip lights up; tap it → it reads "Equipped" again and both tiles show "Equipped" → AC-12
- [x] Right after unlocking a back or table, its tile shows NEW; leave `/profile` and open it again → the NEW is gone, and a NEW character is still NEW in the picker → AC-12
- [x] With Circuit and Rooftop equipped → Home's card backs and the result panel's brand badges use Circuit, Home stays Neon Grid; a match and a tutorial drill play on Rooftop with Circuit backs; Settings, the picker and Profile stay Neon Grid → AC-14
- [x] Equip BLITZ! and Neon Grid again → the match table and card backs look exactly as before this feature → AC-14

## Value sourcing
- [x] Your place, rivals beaten and win come from `matchOver.result` at seat 0: finish 2nd with a tie for 3rd → Place is 20 per rival strictly below you → AC-3
- [x] Chains, slams, powers come from `matchOver.stats[0]`: compare with the result panel's Longest chain, Slams and Powers fired rows; Classic shows none of these lines → AC-3
- [x] Multiplier comes from the setup difficulty: the same match outcome at Easy, Normal and Hard gives ×1, ×1.25, ×1.5 → AC-3
- [x] `bestChain` is the max of `longestChain`; `winsByCharacter` counts your resolved character on Blitz wins only (Classic wins count in `wins` only) → AC-5
- [x] Unlocks come from `unlocksBetween(levelOf(before), levelOf(after))` → AC-6
- [x] The owned pool comes from `profile.owned` at each session start and travels in `setup.pool`: a replay after later unlocks deals the same characters → AC-13
- [x] Badge ring and "N XP to level L + 1" come from `progressOf(profile.xp)`; NEW dot from `fresh.length > 0` → AC-10
- [x] The tutorial grant comes only from the director's `onFirstRunComplete` (first runs, last drill), guarded by `tutorialRewarded`; the done card reads `coachStore.tutorialAward`: finish an earlier drill, a replay or a skip → no grant → AC-7
- [x] Profile level, ring and "N XP to level L + 1" come from `progressOf(profile.xp)`: set XP to 300 → level 3, "260 XP to level 4" → AC-11
- [x] Win rate comes from `stats.wins / stats.matches`, whole percent, halves up: 5 of 8 → "63%" → AC-11
- [x] A locked tile's "Level N" comes from `unlockLevel(id)`: Deep Tide reads "Level 7", Copper Lounge "Level 9" → AC-12
- [x] The card back everywhere comes from `equipped.cardBack` → `looks.cardBack[id]`; the match and tutorial table from `equipped.table` → `looks.table[id]`, and only there → AC-14

## Commands
- [x] `npx jest src/match/__tests__/progression.test.ts src/stores/__tests__/profileStore.test.ts src/match/__tests__/runnerProfile.test.ts src/ui/home/__tests__/progress.test.tsx` → all pass → AC-1 to AC-6, AC-8, AC-10, AC-13, AC-18, AC-19
- [x] `npx jest src/match/tutorial/__tests__/reward.test.ts src/ui/tutorial/__tests__/coach.test.tsx` → all pass → AC-7
- [x] `npx jest src/ui/profile src/ui/theme src/ui/__tests__/PanelIconBadge.test.tsx` → all pass → AC-11, AC-12, AC-14 (and the drift and contrast tests for the new looks)
- [x] `pnpm check` → clean

## Acceptance-criteria coverage
- AC-1 store round trip, sanitize, storage fault (Jest) plus the device relaunch step · AC-2 curve tests · AC-3 matchXp tests and the match steps · AC-4 runner guard tests and the leave early and drill steps · AC-5 award tests · AC-6 track tests and the two level step · AC-8 (plain) result panel tests and steps · AC-10 badge tests and steps · AC-13 picker, Home and runner pool tests and steps · AC-18 breadcrumb test and step · AC-19 dev reset test and step · AC-7 director hook, wiring and done card tests plus the first run, skip and replay steps
- AC-11 profile screen tests and the profile steps · AC-12 locker tests (preview, equip, locked, NEW on close) and the locker steps · AC-14 (colors and placement) provider tests and the looks steps
- Later milestones: AC-9, AC-14 (art images), AC-15 to AC-17, AC-20

## Illustrated art (build plan task 6) · updated 2026-12-06

### UI / manual (iPhone)
- [x] Profile → locker → preview Circuit, Afterglow and Arcade Token one by one → the mini table fan shows the baked art, crisp at the `md` size, with no wordmark → AC-14, AC-15
- [x] Equip each new back, start a match → your hand, the rivals' small fans (44 by 62) and the draw pile all show the art; Home's hero fan shows it too → AC-14
- [x] Equip Rooftop, Deep Tide and Copper Lounge in turn → the match table and the tutorial table show the art edge to edge, with the piles on the calm middle; Home, Settings, the picker and Profile stay Neon Grid → AC-14
- [x] On Rooftop the moon and the BLITZ! sign, on Deep Tide the top waves and on Copper Lounge both lamps stay on screen (no cover crop cuts them) → AC-15
- [x] On Deep Tide, play a 4+ card chain → the magenta edge flash shows over the art → AC-14
- [x] Equip BLITZ! and Neon Grid again → both look exactly as before (wordmark back, gradient and grid) → AC-14
- [x] Sign off on each of the six pieces against `art-concepts.html` (Arcade Token's ring text reads without overlap) → AC-15

### Value sourcing
- [x] The back image comes from `looks.cardBack[equipped.cardBack].image`, the table image from `looks.table[equipped.table].image`; `blitz` and `neonGrid` have none → AC-14
- [x] Each table's `bg` and `bgCenter` match its art (darkest ground, middle); ink and inkDim pass 4.5:1 on both → AC-15

### Commands
- [x] `pnpm bake:art` twice, comparing `shasum assets/art/*/*.png` → identical → AC-15
- [x] Add a broken `assets/art/src/back-broken.svg`, run `pnpm bake:art` → exit 1 with the file named; delete it → AC-15
- [x] `npx jest src/render/effects/__tests__/lookArt.test.tsx src/ui/theme src/ui/profile` → all pass → AC-14, AC-15

### Acceptance-criteria coverage
- AC-14 (art images) lookArt tests and the equip steps · AC-15 bake determinism and failure commands, drift and contrast tests, and your iPhone sign off

## Feel and proof (build plan tasks 7 and 8) · updated 2026-12-07

The curve was retuned on 2026-12-07 (your call) to `xpToReach(n) = 40 + 200(n − 2) + 60(n − 2)(n − 3)`: 40, 240, 560, 1000, 1560, 2240, 3040, 3960 for levels 2 to 9. The steps above now use these numbers.

### UI / manual (iPhone)
- [x] Finish a Normal Blitz match → the XP lines tick in one by one, then "Normal ×1.25", then **+N XP** pops in, then the bar fills from your old total to the new one → AC-8
- [x] Cross a level in a match (Reset profile, then any finished match) → the bar fills to the end, flashes and swells, "Level 2!" pops in with the level up sound and a success haptic, the bar refills inside the new level, then the unlock card lands with its sparkle sound → AC-8, AC-9
- [x] Cross two levels in one reveal (a Hard win right after the tutorial's 40 XP is not enough, so play from about 200 XP) → two fills, two bursts, "Level N!" changes each time, two level up sounds → AC-8, AC-9
- [x] Tap Rematch, then Home, part way through a reveal → the panel closes at once and no level up or unlock sound plays afterwards → AC-8
- [x] Turn on Reduce Motion (Settings → Accessibility → Motion), relaunch, finish a match that levels up → all lines, the total, "Level N!" and the bar show at once with no tick or fill, the level up sound plays once, and the unlock cards still come one at a time → AC-8
- [x] Turn Sound off in Settings → the reveal plays silently; turn Haptics off → no haptic on "Level N!" → AC-9
- [x] With VoiceOver on, finish a match that unlocks something → one announcement, "Plus N XP. Level L. Unlocked X." (each unlock named once), and the bar reads the final value, not a frame of the fill → AC-8
- [x] Tutorial first run (Reset profile, then Reset tutorial) → the last done card shows **+40 XP**, the bar fills from empty to the end, bursts, "Level 2!" with the sound and haptic, rests at "200 XP to level 3", then the Glitch card → AC-7, AC-8, AC-9
- [x] Listen to the two new sounds in the design gallery's audio panel (`progress.levelUp`, `progress.unlock`) → they sit with the set: the level up is brighter than a chain stinger and gentler than the match win → AC-9
- [ ] Perf run on the iPhone 11: Deep Tide table, Arcade Token backs, 3 rivals with full fans, a 7 card hand and a chain burst → stays within spec 0003's 60fps bar → AC-16
- [ ] Impeccable critique of `/profile`, the locker and the result panel reveal on the new Mac's iOS simulator → every finding fixed or waived → AC-20

### Value sourcing
- [x] The reveal's beats come from `revealSteps(award, lineCount)`, read from `matchStore.result.award`: lines = the award's lines plus the multiplier line on Normal and Hard → AC-8
- [x] The fills come from `barFills(xpBefore, xpAfter, levelBefore)`: an award landing exactly on a threshold (the tutorial's 40) ends resting empty in the new level, never full under the old one → AC-8
- [x] Reduce Motion comes from `useMotion().reduced` (read at launch) → AC-8
- [x] The cues go through `playCue`, which follows `soundOn`; the haptic through `haptic`, which follows `hapticsOn` → AC-9

### Commands
- [x] `npx jest src/ui/progress src/ui/home/__tests__/progress.test.tsx src/ui/tutorial/__tests__/coach.test.tsx` → all pass → AC-7, AC-8, AC-9
- [x] `npx jest src/match/__tests__/arenaCurve.test.ts` → 13 pass; the printed rows show each player at level 5 or more by 25 min, 7 to 9 at 60 min, 9 by 80 min → AC-17
- [x] `npx jest src/match/__tests__/progression.test.ts` → every level from 2 to 9 adds an item → AC-17
- [x] `python3 scripts/synth-sfx.py --only progress.levelUp --only progress.unlock` twice, comparing `md5` → identical; `npx jest src/services/audio` → 40 cues, each credited → AC-9
- [ ] `maestro test e2e/profile.yaml` on a dev build → passes → AC-10, AC-11, AC-12
- [x] `pnpm check` → clean

### Acceptance-criteria coverage
- AC-8 reveal tests (timeline, ticks, fills, cards last, unmount, Reduce Motion, announcement) and the reveal steps · AC-9 cue and haptic tests, credits test and the sound steps · AC-16 the perf step · AC-17 the curve suite and the track test · AC-20 the critique step
