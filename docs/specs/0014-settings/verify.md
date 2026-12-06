# Verify: Settings · spec 0014 · updated 2026-12-06
_Steps derived from spec 0014 acceptance criteria and its Value sourcing table. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual (your iPhone in Expo Go, unless marked dev build)
- [x] Launch the app on a fresh install → a gear sits in Home's top right corner, inside the safe area, clear of the notch, over the hero's empty corner; the hero, chips and Play do not move → AC-1
- [x] Before finishing the tutorial, tap the gear → Settings opens (the gear works before the first run) → AC-1
- [x] Tap the gear three times fast → one sheet opens; Play does nothing while it opens → AC-1
- [x] With VoiceOver, focus the gear → it reads "Settings, button" → AC-1
- [x] Settings opens as a sheet at about 60% with a grabber and rounded top corners, and the menu music keeps playing → AC-2
- [x] Top to bottom: "SETTINGS" with a round X, then SOUND (Sound effects, Music, Haptics), HELP (How to play), ABOUT (only the version line) → AC-2, AC-6
- [x] Drag the sheet to full height, then swipe it down → it closes onto Home → AC-2
- [x] Tap the X → back on Home → AC-2
- [x] Each toggle: on shows the thumb right, glowing violet; off shows the thumb left, dim, no glow. It reads the same in a still screenshot → AC-3
- [x] Turn on iOS Reduce Motion and relaunch → the thumb moves with a short slide, no spring overshoot → AC-3
- [x] With VoiceOver, focus each toggle → "Music, switch, on" / "off" → AC-3
- [x] Sound effects off → the toggle makes no tap sound, and chip taps on Home are silent; turn it back on → you hear its tap → AC-4 (Value sourcing: toggle cue)
- [x] Music off → the menu loop fades out at once; on → it comes back → AC-4 (Value sourcing: toggle effect)
- [x] Haptics on → you feel a tick on the toggle; off → no tick anywhere → AC-4 (Value sourcing: toggle cue)
- [x] Tap How to play → the sheet is replaced by the drill list (no sheet behind it); Done lands on Home, and Play works again → AC-5
- [x] Play a drill from Settings' How to play → the tutorial record is unchanged (a first launch player still gets the first run from Play) → AC-5
- [x] The version line reads "Blitz Deck 1.0.0" in Expo Go (no build part) → AC-7 (Value sourcing: version, Expo Go flag)
- [ ] Dev build: the version line reads "Blitz Deck 1.0.0 (build N)" with the EAS build number → AC-7 (Value sourcing: build number)
- [x] Change Mode, Rivals, Difficulty and the character, then reload in Expo Go → back to Blitz, 3 rivals, Normal, Random (memory storage), with no error → AC-8
- [ ] Dev build: flip each toggle and change the setup, kill the app, reopen → the toggles and the setup are kept, and Home's first frame already shows the saved setup (no flash of defaults) → AC-4, AC-8 (Value sourcing: Home first frame)
- [ ] Dev build, fresh install: finish the tutorial's first run, leave the match, kill and reopen → Home shows Blitz, 2 rivals, Easy → AC-8 (Value sourcing: setup after the first run)

## Commands
- [x] `npx jest src/ui/__tests__/Toggle.test.tsx src/ui/settings src/ui/__tests__/settingsRoute.test.tsx src/ui/__tests__/homeRoute.test.tsx` → all pass → AC-1 to AC-7
- [x] `npx jest src/stores src/services` → all pass, including the restart simulations for `setupStore` and `settingsStore` and the broken record cases → AC-4, AC-6, AC-8
- [x] `npx jest src/ui/theme/__tests__/designDrift.test.ts` → the `toggle.*` tokens match DESIGN.md → AC-3
- [x] `npx jest src/ui/match/__tests__/e2eFlow.test.ts` and `maestro check-syntax e2e/settings.yaml` → parse clean, every id exists → AC-9
- [ ] Dev build: `maestro test e2e/settings.yaml` → passes; then `maestro test e2e/home.yaml` still starts on 3 rivals and Normal (the skip subflow resets the saved setup) → AC-9, AC-8
- [ ] Set `LEGAL_URLS.privacy` to an `https` test page locally → the Privacy policy row appears and opens it in the in app browser; a burst of taps opens one browser; set it to `http://…` → the row is hidden. Revert before committing → AC-6 (Value sourcing: legal rows)
- [x] `pnpm check` → clean → all

## Acceptance-criteria coverage
- AC-1: gear placement, burst, VoiceOver, before first run · homeRoute and homeRouteProduction tests
- AC-2: sheet look, music, close and swipe · settingsRoute and SettingsScreen tests
- AC-3: on and off look, Reduce Motion, VoiceOver · Toggle test, drift test
- AC-4: each toggle's effect and cue, restart on dev build · SettingsScreen test, settingsStore restart test
- AC-5: How to play replace and Done to Home, no tutorial write · settingsRoute test, Maestro flow
- AC-6: hidden rows, https only, in app browser, burst guard, fallback and report · legal and SettingsScreen tests, local URL step
- AC-7: version line in Expo Go and dev build · appInfo, appVersion and SettingsScreen tests
- AC-8: saved setup across restarts, broken records, first match remembered · setupStore and tutorialRoute tests, dev build steps
- AC-9: Jest, Maestro syntax and run, iPhone check · Commands above
