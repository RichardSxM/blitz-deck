# Verify: Profile, XP and unlocks · spec 0015 · updated 2026-12-06
_Steps derived from spec 0015 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones. Milestone 1 (the plain progression loop) so far; later milestones add their steps here._

## UI / manual
- [ ] Fresh install (or Home dev tools → **Reset profile**) → the Home badge (top left) shows `1`, no NEW dot; VoiceOver reads "Level 1, 0 of 40 XP to the next level, open profile" → AC-10, AC-19
- [ ] Play an Easy, 1 rival Classic match and lose → result panel shows only "Finished +40", no multiplier line, **+40 XP**, "Level 2!", the bar at "Level 2" and "100 XP to level 3", then the Glitch unlock card → AC-3, AC-6, AC-8
- [ ] On the Glitch card tap **Use Glitch** → it reads "Playing as Glitch"; tap Rematch in Blitz → you play as Glitch from that very match → AC-8
- [ ] Win a Normal, 3 rival Blitz match → lines Finished 40, Place 60, Win 30, plus any Chains, Slams, Powers (capped 25, 30, 20), then "Normal ×1.25", and the total is the subtotal × 1.25 rounded, halves up → AC-3
- [ ] Cross two levels in one match → both unlock cards show one at a time, Next moves on, Next on the last closes them; Rematch and Home work at every step → AC-6, AC-8
- [ ] Back to Home with unseen unlocks → the badge carries the NEW dot and its label ends "new unlocks"; the badge opens `/profile` (Level section, back button returns Home) → AC-10, AC-11 (partial)
- [ ] Open the character picker at level 1 → Glitch and Aegis are dimmed with a lock and "Level 2" / "Level 5", taps do nothing; a NEW badge shows on a freshly unlocked character and is gone after closing the picker → AC-13
- [ ] Save Aegis as your pick (an older build, or own it then **Reset profile**) → Home shows Random, Play sends `character=random`, and you never play as a locked character → AC-13
- [ ] Pause mid match → Home, or Restart → XP and `stats.matches` unchanged → AC-4
- [ ] Finish a tutorial drill → no XP block on any drill result → AC-4
- [ ] Kill and relaunch the app on a dev build → level, owned items and equipped look are the same → AC-1
- [ ] After a match, Sentry shows one `profile` breadcrumb with total, levelBefore, levelAfter, unlocked → AC-18

## Value sourcing
- [ ] Your place, rivals beaten and win come from `matchOver.result` at seat 0: finish 2nd with a tie for 3rd → Place is 20 per rival strictly below you → AC-3
- [ ] Chains, slams, powers come from `matchOver.stats[0]`: compare with the result panel's Longest chain, Slams and Powers fired rows; Classic shows none of these lines → AC-3
- [ ] Multiplier comes from the setup difficulty: the same match outcome at Easy, Normal and Hard gives ×1, ×1.25, ×1.5 → AC-3
- [ ] `bestChain` is the max of `longestChain`; `winsByCharacter` counts your resolved character on Blitz wins only (Classic wins count in `wins` only) → AC-5
- [ ] Unlocks come from `unlocksBetween(levelOf(before), levelOf(after))` → AC-6
- [ ] The owned pool comes from `profile.owned` at each session start and travels in `setup.pool`: a replay after later unlocks deals the same characters → AC-13
- [ ] Badge ring and "N XP to level L + 1" come from `progressOf(profile.xp)`; NEW dot from `fresh.length > 0` → AC-10

## Commands
- [ ] `npx jest src/match/__tests__/progression.test.ts src/stores/__tests__/profileStore.test.ts src/match/__tests__/runnerProfile.test.ts src/ui/home/__tests__/progress.test.tsx` → all pass → AC-1 to AC-6, AC-8, AC-10, AC-13, AC-18, AC-19
- [ ] `pnpm check` → clean

## Acceptance-criteria coverage
- AC-1 store round trip, sanitize, storage fault (Jest) plus the device relaunch step · AC-2 curve tests · AC-3 matchXp tests and the match steps · AC-4 runner guard tests and the leave early and drill steps · AC-5 award tests · AC-6 track tests and the two level step · AC-8 (plain) result panel tests and steps · AC-10 badge tests and steps · AC-13 picker, Home and runner pool tests and steps · AC-18 breadcrumb test and step · AC-19 dev reset test and step
- Later milestones: AC-7, AC-9, AC-11 (full), AC-12, AC-14 to AC-17, AC-20
