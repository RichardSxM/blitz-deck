# 0014. Settings: decision record

## Context

Settings (#15) is mostly a screen over parts that already exist: spec 0012 built `settingsStore` (three audio toggles on MMKV, with a memory fallback in Expo Go), and spec 0013 built the drill list at `/tutorial?replay=1`. Three calls were open: where the Privacy and Terms rows point before #19 writes and hosts those pages, how a player reaches Settings from a Home screen whose first screen is already full (hero, three chip rows, Play, How to play), and whether `setupStore`, memory only since spec 0006, should survive a restart.

Forces: the store rules require an easily reached in app privacy policy link at submission, but no store submission happens before #19 and #20. The quality bar is high, so nothing disabled or "coming soon" should be able to leak into a release. DESIGN.md bans system switches, sheets styling and buttons in game UI. The dev machine cannot build SDK 58 locally and the free EAS quota is being saved, so anything native must work in Expo Go today and wait for one shared dev build. Settings must take effect at once and persist across restarts (the scope's done bar).

## Options considered

### Legal rows before #19

1. **Hide until set.** One constant, rows appear when #19 fills it. Pro: nothing broken ever ships. Con: the final layout is not seen until #19, and Maestro cannot tap real rows yet.
2. **Show as "Coming soon", disabled.** Pro: the final layout now. Con: a forgotten disabled row could ship.
3. **Placeholder page now.** Pro: real links today. Con: settles #19's hosting early, and a stub privacy page is worse than none.
4. **Text bundled in the app.** Pro: no hosting. Con: the stores still need a public URL, so the text lives in two places.

### Settings entry on Home

1. **Gear in the top right corner.** Pro: the convention players expect, costs the setup no space. Con: a small icon target is less discoverable than words.
2. **Text link beside How to play.** Pro: very visible. Con: crowds the bottom and makes Settings look secondary.
3. **Gear plus a pause menu row.** Pro: mute mid match. Con: more surface to build and test now.

### Remembering the setup

1. **All four fields, saved on every change.** Pro: Home reopens exactly as left, no extra code path. Con: a browsed but unplayed setup is what returns.
2. **All but Character.** Pro: variety each launch. Con: inconsistent; players who pick a character re pick it.
3. **Save only on Play.** Pro: remembers what you actually played. Con: a second write path, and chips "forgetting" taps surprises.
4. **Session only.** Pro: nothing to build. Con: the Hard player taps Hard every session (spec 0006's known cost).

## Rationale

Hiding the legal rows is the only option where a mistake fails safe: if #19 slips, the app simply has no row, and #19's done bar plus the store review both catch it before release, whereas a disabled or placeholder row can pass review looking finished. The in app browser keeps players inside the game and is already in Expo Go, so it costs nothing until the shared dev build.

The gear uses an icon the design system already lists, and spec 0006 already warned that the first screen has no room for more rows. A form sheet matches the character picker, so the app has one way to show a light panel over Home; the cost is that a much longer Settings (after #16 and #18) may need a full screen route. Swapping the sheet for the drill list (rather than stacking a full screen route on a sheet) avoids a navigation pattern that behaves differently on iOS and Android, and lets spec 0013's Done rule work unchanged.

Persisting `setupStore` on every change reuses the exact pattern of `settingsStore` and `tutorialStore` (persist, a sanitize step from both `migrate` and `merge`), and MMKV's synchronous reads mean Home never flashes the defaults. Field by field sanitizing means a future bad value (a character removed by #16) costs only that field. The build number needs `expo-application`, because remote versioning keeps it out of the config; this corrects an earlier note in the design conversation that the version line needed no new dependency.
