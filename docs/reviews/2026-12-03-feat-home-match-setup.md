# Review, feat/home-match-setup, 2026-12-03

**Reviewed by**: Sonnet 5.5 (author on Sonnet 5.5)
**Scope**: 23 files, branch vs main
**Verdict**: Approve with nits

## Summary
Replaces the scaffold home with the real one per spec 0006: hero with a once-per-process entrance, two radio ChoiceChips rows backed by an in-memory Zustand store, a two-line difficulty hint, and a guarded Play that pushes `/match`. The press flare is extracted into `pressFlare.ts` and shared with Button. Typecheck, Prettier, ESLint (zero warnings) and all of `src/ui` and `src/stores` (213 tests) pass. No blockers or majors found. The open items are test strength and device-only verification still owed under build step 5.

## Minor
### 🟡 "Plays on first render only" test asserts only the flag, `src/ui/home/__tests__/HomeScreen.test.tsx:152`
**Problem**: The test checks `hasIntroPlayed()` before and after the first render and after a remount. It never checks that the second mount starts settled (opacity 1, no rise), which is the AC-7 behavior. The settled-start branch (`start = 1`) in `HomeHero` is untested.
**Why it matters**: Someone could break the `useState(() => !introPlayed)` read and the test would still pass. The flag would be true either way.
**Suggested fix**: After the remount, assert the hero cards' animated style is the settled one (opacity 1, translateY 0), or export the initial progress from a pure helper and test that.

### 🟡 Maestro `checked: true` on iOS is unproven, `e2e/home.yaml:17`
**Problem**: The flow asserts radio state with `assertVisible ... checked: true`. React Native maps `accessibilityState.checked` for the radio role differently on iOS (selected/value) than on Android. The flow has not been run yet (it rides with #20).
**Why it matters**: The first automated run may fail for a harness reason rather than a regression. The iPhone dev build is the primary target.
**Suggested fix**: Run it once on the iOS dev build before ticking step 5. If `checked` does not resolve, fall back to `selected` or assert the hint text and pause line only.

### 🟡 Small-screen and large-text layout is unverified, `src/ui/home/HomeHero.tsx:79`
**Problem**: AC-1 requires everything to fit without scrolling from 375 x 667. The hero is `flex: 1` and absorbs whatever space is left. Nothing in the code or tests guards a minimum. With Large Text on, the chips and the two-line hint grow and the hero (wordmark plus fan) could be squeezed or clipped. Build step 5 (SE simulator) is still open.
**Why it matters**: A clipped hero on the smallest supported phone breaks the stated bar.
**Suggested fix**: Check SE and Large Text in a simulator as step 5 plans. If it clips, give the hero a minHeight or drop the fan below a height threshold.

### 🟡 First-frame jump in non-production variants, `src/ui/home/HomeScreen.tsx:79`
**Problem**: `viewport` starts at 0, so `FirstScreenFrame` renders with `flex: 1` inside a ScrollView content container. After `onLayout` it switches to a fixed height. That may cause one relayout visible under the entrance.
**Why it matters**: Dev-only, cosmetic, and it could confuse the device check of the entrance.
**Suggested fix**: Accept it, or measure from `useWindowDimensions` minus the safe-area insets instead of onLayout.

## Nits
- ⚪ `src/ui/home/HomeHero.tsx:98`, the intro effect has no cleanup (`cancelAnimation`) if home unmounts mid-entrance. Harmless today because a remount starts settled.
- ⚪ `src/ui/ChoiceChips.tsx:122`, the glow `boxShadow` color is `tint` and does not follow the press level. It is only the opacity that animates, which is fine, but a comment would help.
- ⚪ `src/ui/ChoiceChips.tsx:48`, the row label passes `color={color.ui.ink}`, while the spec's layout notes ask for Lavender Ink. Confirm the token matches.

## Strengths
- Play guard is simple and correct: ref reset on focus, immediate reset when the push throws, error reported through `reportError`. Both paths are tested, including the tap burst.
- Clean seams: the route stays thin, `HomeScreen` is router-free and testable, and `difficulty.ts` is the single source of the level words. `ui/` imports `Difficulty` via the store, so the import-direction rule holds (lint passes).
- Accessibility is done properly and tested through roles, labels and `checked` state: radiogroup/radio, hidden hero wrapper, live-region hint, 44pt targets.
- The Button flare extraction (`usePressFlare` and `flareLevel`) has no behavior change and is covered by `pressFlare.test.ts`.
- The introPlan and HERO_CARDS tests pin the spec's timings and card faces to the engine via `cardOf`.

## Test coverage
Good for the logic: setup store defaults and setters, chip roles and state, hint per level, remount memory, route push params, tap-burst guard, throwing push, production variant, difficulty helpers and press flare. Gaps: the settled-on-second-visit behavior (above), and motion and layout itself, which are device checks owed under step 5.
