# 0003. Neon sign design system: typed tokens, baked glow images and an on device gallery

**Date**: 2026-12-02
**Status**: In Progress

## Summary

Blitz Deck gets one original neon arcade look: dark "neon sign" cards in magenta, cyan, lime and amber, each color with its own corner shape, on a deep indigo grid table. Every color, font, size, glow and motion value lives in one typed file (`src/ui/theme/tokens.ts`) that normal views and the Skia graphics layer both read, and `docs/DESIGN.md` mirrors it for people and for the Impeccable design skill. Card glow is painted once at startup into three small white images, and each card shows one tinted to its color, so glow costs nothing per frame and layers correctly in a fanned hand. A dev only Design Gallery screen shows every component and measures dropped frames live on your iPhone.

## Requirements

**User stories**:
- As a player, I want every card to read at a glance (color, number or action) even mid swipe, so that fast play feels fair.
- As a colorblind player, I want each color to carry its own shape, so that I can tell cards apart without relying on hue.
- As a player with Reduce Motion on, I want calm motion that still shows what was played.
- As the builder of later features (#5 Match table onward), I want ready components and tokens, so that no screen invents its own look.
- As the studio, I want the look written down and checked for originality, so that every future title and agent builds on the same system.

**Acceptance criteria**:
- **AC-1**: `src/ui/theme/tokens.ts` exports typed tokens matching the token model below, with card colors keyed by the engine's `Color` (`a` to `d`). The ESLint color rule (Key invariants) passes, which means `src/app/_layout.tsx` and `src/app/index.tsx` are migrated to tokens.
- **AC-2**: `docs/PRODUCT.md` (the context file for Impeccable, the design skill chosen here) records platform `adaptive` and the brand commitment "custom neon game UI, never iOS HIG or Material styling". `docs/DESIGN.md` covers color, type, spacing, radius, glow, motion, effect tiers, card art direction, names, the originality checklist and font licenses. Its frontmatter holds the pinned keys (see *DESIGN.md frontmatter*). A Jest drift test fails when a token color or font family is missing from the frontmatter, or the frontmatter holds a color that is not a token.
- **AC-3**: `Card` renders every face in the deck at sizes `sm`, `md` and `lg`: numbers 1 to 9 and Block, Flip, +2 (engine `skip`, `reverse`, `draw2`) in all four colors, Prism (`wild`), Prism +4 (`wild4`), Bomb (`bomb`) and the card back. The face follows *Card face layout*. A Prism with `chosenColor` shows that color's outline and corner shape.
- **AC-4**: `Card` has four states, and each differs in shape or position, not color alone: `rest` (outline 1.5, glow 0.55), `playable` (raised 6, outline 3, glow 0.9, slow pulse; the raise alone tells it from `rest` in a still frame and under Reduce Motion), `selected` (lifted 14 and scaled 1.06, outline 2.5, glow 1.0), `disabled` (outline 1, body opacity 0.45, glow 0.2). Sizes are in design units.
- **AC-5**: Before the splash hides, the app bakes three white glow sprites (one per card size) using the CPU path the spike proved. Each `Card` renders its sprite as an image behind its body, tinted to its glow color, with opacity from its state. Glow moves and layers with its card and has no per frame cost. If baking fails, cards fall back to an RN shadow glow and Sentry gets a report.
- **AC-6**: `Button` has variants `primary`, `secondary`, `icon` and `blitz`, with press feedback on the UI thread (scale 0.96, glow and border flare). Disabled buttons dim to 0.4 opacity and expose `accessibilityState.disabled`. Every button's hit area is at least 44 × 44 design units. An `icon` button requires an `accessibilityLabel`.
- **AC-7**: `Panel`, `BlitzMeter`, `PlayerChip`, `Badge` and `GameText` render from tokens only. `BlitzMeter` has one segment per step from 0 to a required `max`, and pulses when full.
- **AC-8**: Accessibility, as written in *Accessibility contract*: roles, states, spoken labels, `testID`s, the meter value, text scaling up to 1.3× with set layout rules, and contrast of at least 4.5:1 for every text and surface pair in the contrast test.
- **AC-9**: With Reduce Motion on (read at launch), every animation goes through the `useMotion()` helpers, so cards still move with short fades and no overshoot instead of snapping. Particles, grid shimmer, screen shake and the `playable` pulse stop. No game timing changes.
- **AC-10**: The effects tier starts at `high`. When `JankMonitor` counts more than 10% janky frames in each of 3 consecutive 120 frame windows, the tier drops to `low` for the session, and a Sentry breadcrumb records it. `useEffects()` returns the active budgets, with all of them zeroed or off under Reduce Motion.
- **AC-11**: Chakra Petch (600, 700) and Inter (400, 600) load before the first screen, in RN text and in Skia (the gallery has a Skia text sample). If a font fails to load, the app falls back to the system font, reports to Sentry, and hides the splash within 3 seconds, without crashing.
- **AC-12**: Table background, grid, vignette and card back come only from the active `theme`. Swapping to the gallery's throwaway second theme changes them with no component edits. The back's glow is tinted from the theme, so nothing needs a rebake.
- **AC-13**: The dev route `src/app/dev/design-gallery.tsx` shows every component, face, size and state, a stress scene (30 `md` cards animating, 300 particles) and an on screen jank meter. Like `render-spike.tsx`, it redirects to `/` only when `Constants.expoConfig.extra.appVariant === 'production'`, so it works in `pnpm start:go:perf`. On the iPhone 11 in that mode, the stress scene shows under 1% janky frames over 30 seconds.
- **AC-14**: The originality checklist in `docs/DESIGN.md` passes. An Impeccable `critique` and `audit` of gallery screenshots taken on your iPhone has every P0 and P1 finding fixed or waived in writing, and you sign off. This is a human gate.
- **AC-15**: All user visible color and action names come from `names` tokens. A test renders the full gallery tree and fails if any text node or `accessibilityLabel` matches `/\b(Skip|Reverse|Wild|Draw Two)\b/` (case sensitive).

## Decision

**Chosen option**: Option 1: a typed token module with React Native components, glow baked once into tinted per card images, and an Impeccable plus on device gallery workflow.

Build the system as `src/ui/theme/` tokens read by RN styles and Skia paints, card views in `src/render/cards/`, glow sprites, table and particles in `src/render/effects/`, controls in `src/ui/`, documented in `docs/DESIGN.md` and proved in a dev Design Gallery.

**Implementation skills**:
- `react-native-skia` (`tristanmanchester/agent-skills`, `.agents/skills/react-native-skia/`): offscreen surfaces for sprite baking, Atlas particles, Skia fonts.
- `reanimated-skia-performance` (`andreev-danila/skills`, `.agents/skills/reanimated-skia-performance/`): shared values, press animations, jank diagnosis. Use only what fits Reanimated 4.7 / worklets 0.13 / Skia 2.14.
- `expo-router` (`expo/skills`, `.agents/skills/expo-router/`): the dev gallery route and its redirect.
- To install at build task 1, **by you after reading each** (as with spec 0001's community skills): `impeccable` (`pbakaus/impeccable`), `expo-animation` (`expo/skills`), `game-ui-ux` (`gamedev-skills/awesome-gamedev-agent-skills`), `mobile-app-ui-design` (`ceorkm/mobile-app-ui-design`).
- Already available at user level: `ui-ux-pro-max`, `frontend-design` (direction and craft).

## Rationale

Reasoning, the options compared, the tooling landscape scan and the cross check outcome: see [rationale.md](rationale.md).

## Feature design

All sizes are in **design units** (the 390 × 844 design space from spec 0001, scaled to the screen).

### Visual direction (confirmed)

| Area | Decision |
|---|---|
| Style | Clean neon arcade: deep dark table, crisp vectors, saturated glowing edges, generous empty space |
| Card face | **Neon sign**: near black body, outline in the card's color (RN border), big numeral or icon in that color with an RN `textShadow` or SVG glow, and a baked glow image behind the body. No live blur anywhere on cards |
| Table | Deep indigo, faint grid, soft vignette, drawn in Skia behind the cards |
| Panels | Dark indigo surface, thin neon edge, no blur |
| Buttons | Neon tube outline with a glowing label; on press it flares and fills. `blitz` is bigger and pulses |
| Meter | Segment bar; cells light one by one, glow rises with fill, pulses when full |
| Card back | Tilted "BLITZ!" wordmark glowing on a dark body with a thin neon frame (colors from `theme`) |
| Fonts | Chakra Petch (display, numerals, wordmark), Inter (UI text, tabular numbers) |
| Icons | Card icons and color shapes: custom SVG paths via `react-native-svg`. UI controls: Phosphor |
| Mock up | [Neon sign vs glass preview](https://claude.ai/artifact/UdAKq8xoYfuzozpoCoFjDe) (a browser mock for reference only, not the source of truth) |

### Data model sketch (the token model, confirmed)

`tokens.ts` is the source of truth. Every color is stored as an explicit lowercase `#rrggbb` or `#rrggbbaa` (no derived colors at runtime), so `DESIGN.md` can mirror it exactly. These starting values are this spec's picks: tune them in the gallery, and change `tokens.ts` and `DESIGN.md` in the same commit.

| Group | Fields | Starting values |
|---|---|---|
| `color.card` | per key `a`,`b`,`c`,`d`: `base`, `dim` | a magenta `#ff2bd6`, b cyan `#22e4ff`, c lime `#b6ff2e`, d amber `#ffb020`. `dim` = base at alpha `59` (35%), e.g. `#ff2bd659` |
| `color.prism` | `stops[4]`, `edge` | the four card bases in a, b, c, d order; `edge` `#ffffff` |
| `color.bomb` | `core`, `glow` | core `#fff4e0`, glow `#ff4d5e` |
| `color.ui` | `ink`, `inkDim`, `surface`, `surfaceEdge`, `cardBody`, `focus`, `success`, `warn`, `danger` | `#edebff`, `#9c97c9`, `#120d2e`, `#6c5cff`, `#0e0a22`, `#ffffff`, `#5cffb0`, `#ffe14d`, `#ff4d5e` |
| `symbol` | per key: `name`, `path` (SVG, 12 × 12 viewBox) | a diamond, b circle, c triangle, d square |
| `type` | `family.display` {`name` "Chakra Petch", `assets` `ChakraPetch_600SemiBold`, `ChakraPetch_700Bold`}, `family.ui` {`name` "Inter", `assets` `Inter_400Regular`, `Inter_600SemiBold`}, `scale`, `maxScale` | Scale (size / weight): `hero` 48/700, `title` 32/700, `heading` 22/600 (display); `body` 16/400, `label` 14/600, `caption` 12/400 (ui). Card numerals (display 700): `sm` 26, `md` 46, `lg` 74, corner 13. `maxScale` 1.3 |
| `space` | steps | 2, 4, 8, 12, 16, 24, 32, 48 |
| `radius` | `card.sm/md/lg`, `button`, `panel`, `chip` | 6, 10, 14, 14, 18, 999 |
| `size.card` | `ratio`, `sm`, `md`, `lg` | 5:7; 44×62, 76×106, 120×168 |
| `size.hit` | `min` | 44 |
| `cardState` | per state: `outline`, `glow`, `bodyOpacity`, `lift`, `scale` | rest 1.5 / 0.55 / 1 / 0 / 1; playable 3 / 0.9 / 1 / 6 / 1; selected 2.5 / 1.0 / 1 / 14 / 1.06; disabled 1 / 0.2 / 0.45 / 0 / 1. `playable` pulse: glow 0.9 to 1.0 over `slow`, looping |
| `glow` | per card size: `sigma`, `pad`; `bakeScaleMax`; `textShadowRadius` | sigma sm 4, md 8, lg 12; pad = 2 × sigma; `bakeScaleMax` 3; text shadow radius sm 4, md 8, lg 12 |
| `press` | `scale`, `flareGlow`, `flareOutline` | 0.96; glow 0.55 to 1.0; outline 1.5 to 2.5 (in `instant`, out `base`) |
| `motion` | `duration` (instant, quick, base, slow, hero), `spring` (snappy, bouncy, gentle), `reduced` (same keys) | 90, 160, 240, 400, 700 ms. snappy {damping 20, stiffness 320}, bouncy {12, 220}, gentle {26, 140}. `reduced`: every duration capped at 160, every spring replaced by `quick` timing with no overshoot |
| `effects` | `high`, `low`: `particleBudget`, `gridShimmer`, `screenShake` | high 300 / on / on; low 120 / off / off |
| `jank` | `frameMs`, `jankMs`, `ignoreGapMs`, `window`, `badRatio`, `badWindows` | 16.67, 20.67 (spike rule: 1000/60 + 4), 500, 120, 0.10, 3 |
| `theme` (swappable) | `table.bg`, `table.bgCenter`, `table.grid`, `table.vignette`, `cardBack.body`, `cardBack.frame`, `cardBack.logo` | default theme `neonGrid`: `#0b0820`, `#140f38`, `#7c6cff21`, `#0000008c`, `#0e0a22`, `#8b7bff`, `#8b7bff` |
| `names` | `color` per key; `face` per engine face (`label`, `spoken`) | Magenta, Cyan, Lime, Amber. `skip` Block; `reverse` Flip; `draw2` "+2" / "plus 2"; `wild` Prism; `wild4` "Prism +4" / "Prism plus 4"; `bomb` Bomb |

Relationships: `color.card`, `symbol` and `names.color` share the engine `Color` keys. `names.face` and the card icon set share the engine face values. Only `theme` is swappable; the other groups are fixed.

### DESIGN.md frontmatter (pinned keys)

`/impeccable document` writes `docs/DESIGN.md`. After it runs, make sure the frontmatter holds exactly these keys, adjusting by hand if Impeccable emits a different shape:
- `colors`: a flat map from token path (`card.a.base`, `ui.ink`, `theme.neonGrid.table.grid`, …) to the same lowercase hex string as `tokens.ts`.
- `typography.families`: `display: "Chakra Petch"`, `ui: "Inter"` (the `name` fields, never the asset keys).
- `radius` and `spacing`: the same numbers as the tokens.

The drift test (devDependency `yaml`) parses the frontmatter, lowercases hex values, and compares both ways for colors and families.

### Card face layout

- `md`, `lg`: corner marks top left and bottom right (rotated 180°). Each mark is the face label (digit, "+2", or a small icon for Block, Flip, Prism, Prism +4 and Bomb) above the color shape. The big center glyph is the digit or icon. Prism +4 shows the Prism icon with "+4" under it.
- `sm`: no corners. Big center glyph, with the color shape below it.
- Prism icons use the `color.prism.stops` gradient. Bomb uses `color.bomb` and has no color shape. Prism and Prism +4 have no shape unless `chosenColor` is set.
- Card icons live in `src/render/cards/icons.ts` as SVG paths on a 48 × 48 viewBox: `block`, `flip`, `plus2`, `prism`, `bomb`.
- Glow color per card: its `color.card[color].base`; Prism `color.prism.edge` (or the `chosenColor` base); Bomb `color.bomb.glow`; back `theme.cardBack.frame`.

### Accessibility contract

- **Card**: `accessible`; role `button` when `state` is `playable` or `selected`, otherwise `image`. `accessibilityState` {`selected`, `disabled`}. Label: `names.color` + `names.face.spoken` ("Cyan 7", "Magenta Block", "Prism plus 4"), with a Prism that has a chosen color read as "Prism, Cyan chosen" and a face down card read as "Face down card". `testID` is required, and face up cards use the scheme `card-<id>`.
- **Button**: role `button`, `accessibilityState.disabled`, `minWidth`/`minHeight` 44 plus `hitSlop` when the drawn button is smaller. The label is one line, using `adjustsFontSizeToFit` with a minimum scale of 0.8.
- **BlitzMeter**: role `progressbar`, `accessibilityValue` {`min` 0, `max`, `now`}, label "Blitz meter, 3 of 5".
- **PlayerChip**: the name scales (one line, tail ellipsis). The card count stays fixed size in Inter tabular figures. The label reads "Nova, 4 cards, their turn".
- **Badge**: one line, scales, `maxWidth` 160, tail ellipsis. Label text is `color.ui.cardBody` on the tone fill.
- **Text scaling**: `GameText` sets `maxFontSizeMultiplier` = `type.maxScale` and is the only text component UI code uses. Card and HUD count text set `allowFontScaling={false}`.
- **Contrast test**: every pair of `ink`/`inkDim` on `surface`, `cardBody` and `theme.table.bg`, Button label on `surface`, and Badge label on each tone. Each pair must be at least 4.5:1.

### Component surface

| Component (path) | Key props / returns | Notes |
|---|---|---|
| `Card` (`src/render/cards/Card.tsx`) | `cardId: CardId`, `faceUp`, `size`, `state`, `chosenColor?: Color`, `style?` (animated), `testID` (required) | `Animated.View`. Lift and scale from `cardState` are applied **inside** Card, layered on the caller's `style` (position from #5). Imports no Skia |
| `CardFace`, `CardBack` (`src/render/cards/`) | face inputs | SVG + text, pure |
| `bakeGlowSprites()` (`src/render/effects/glowSprites.ts`) | runs once; stores `{sm, md, lg}` PNG data URIs in a module singleton; `useGlowSprite(size)` | Spike path: `Skia.Surface.Make` → `makeImageSnapshot().makeNonTextureImage()` → `encodeToBase64()`. Scale = `min(PixelRatio.get(), glow.bakeScaleMax)`. White blurred rounded rect at card size + pad. On null surface or encode failure: return null, report to Sentry |
| `CardGlow` (`src/render/cards/CardGlow.tsx`) | `size`, `color`, `intensity` (shared value) | `Image` with the sprite and `tintColor`, absolutely placed behind the body, offset by `-pad`, opacity = intensity. Fallback when no sprite: RN `shadowColor` / `shadowRadius` / `shadowOpacity` |
| `TableBackground` (`src/render/effects/TableBackground.tsx`) | theme, `gridShimmer` | Skia gradient, grid and vignette |
| `ParticleLayer` (`src/render/effects/ParticleLayer.tsx`) | `budget` | Promoted from the spike's Atlas particles; 0 renders nothing |
| `Button` (`src/ui/Button.tsx`) | `variant`, `label?`, `icon?`, `onPress`, `disabled?`, `testID`, `accessibilityLabel` (required for `icon`) | Press animation via `useMotion()`; flare uses RN border and shadow animated styles |
| `Panel` (`src/ui/Panel.tsx`) | `title?`, `children`, `testID?` | |
| `BlitzMeter` (`src/ui/BlitzMeter.tsx`) | `value`, `max` (required), `testID` | The caller passes `max` from the match ruleset (`meterMax`). Value clamped to 0 to `max` |
| `PlayerChip` (`src/ui/PlayerChip.tsx`) | `name`, `cardCount`, `active`, `testID` | |
| `Badge` (`src/ui/Badge.tsx`) | `label`, `tone: 'brand'\|'success'\|'warn'\|'danger'` | `brand` fill = `theme.cardBack.frame` |
| `GameText` (`src/ui/GameText.tsx`) | `variant`, `children` | |
| `Icon` (`src/ui/Icon.tsx`) | `name`, `size`, `weight` | Allowed names: `Pause`, `Play`, `X`, `ArrowLeft`, `GearSix`, `SpeakerHigh`, `SpeakerSlash`, `ArrowClockwise`, `Question`, `Trophy`. Each is imported individually, never from the package root |
| `ThemeProvider`, `useTheme()` (`src/ui/theme/theme.tsx`) | active theme | Default `neonGrid` |
| `useMotion()` (`src/ui/theme/motion.ts`) | `timing(name)`, `spring(name)`, `reduced` | Every config sets `reduceMotion: ReduceMotion.Never` and uses `motion.reduced` values when `useReducedMotion()` is true. Reduce Motion is read at launch; a change applies on the next launch |
| `useEffects()` (`src/render/effects/effects.ts`) | `{particleBudget, gridShimmer, screenShake, tier}` | `effects[tier]`, all zero or off under Reduce Motion |
| `JankMonitor` (`src/render/effects/tier.ts`) | mounted by the gallery now and by #5's match screen later | Frame callback, deduped per timestamp (spike pattern). For each gap `dt`: ignore it if over `ignoreGapMs` (backgrounding), else count `max(1, round(dt / frameMs))` frames, of which those over budget count as janky (`round(dt / frameMs) - 1` dropped, plus the frame itself when `dt > jankMs`). Never persisted |
| `useAppFonts()` (`src/ui/theme/fonts.ts`) | `{ready, skiaFonts}` | Called in root `_layout.tsx` with `bakeGlowSprites()`. The splash hides when both finish, or after 3 s |

### Value sourcing

| Action | Value produced / displayed | Source |
|---|---|---|
| Card face | color, number or action | `cardOf(cardId)` in `src/engine/cards.ts` |
| Card face | hue, shape, glyph | `color.card`, `symbol`, `icons.ts`, `names.face.label` |
| Card a11y label | spoken name | `names.color` + `names.face.spoken`; Prism chosen and face down wording per *Accessibility contract* |
| Prism on the discard | chosen color | `chosenColor` prop, passed by #5 from engine state (the discard's active color) |
| Card state | rest / playable / selected / disabled | prop from the caller (#5 derives `playable` from `legalPlays`) |
| Card lift, outline, glow, opacity | numbers | `cardState[state]` tokens, applied inside `Card` |
| Card position | x, y, rotation | caller's animated `style` (#5 timeline; the gallery's own driver here) |
| Glow image | sprite, tint | `useGlowSprite(size)`, tinted by the glow color rule in *Card face layout* |
| Meter | value, max | props: `SeatState.meter` and `meterMax` from the match, passed by #5/#8 |
| Player chip | name, card count, active | props from #5 (engine `view`); bot names from #6 |
| Motion | durations, springs | `useMotion()` → `motion` or `motion.reduced` |
| Effects | particle budget, shimmer, shake | `useEffects()` → `effects[tier]` and Reduce Motion |
| Tier | high / low | `JankMonitor` using the `jank` tokens |
| Text size | scale | OS font scale capped by `type.maxScale` in `GameText` |
| Table, card back | colors | `useTheme()` |
| Fonts | font files | `@expo-google-fonts/chakra-petch` and `@expo-google-fonts/inter` (the four weights in `type.family.*.assets`), loaded by `expo-font` and Skia `useFonts` |
| Gallery access | allowed or redirect | `Constants.expoConfig.extra.appVariant` (from `app.config.ts`) |

### Key invariants

- **Colors live only in `src/ui/theme/`.** Add an ESLint config block for `src/ui/**`, `src/render/**` and `src/app/**`, ignoring `src/ui/theme/**`, `src/render/spike/**` and `__tests__`, using `no-restricted-syntax` on:
  - `Literal` and `TemplateElement` values matching `/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i` or `/^(?:rgb|rgba|hsl|hsla)\(/i`;
  - `Literal` values in this list of named colors: `white`, `black`, `red`, `green`, `blue`, `yellow`, `orange`, `purple`, `pink`, `gray`, `grey`, `cyan`, `magenta`.

  `transparent` is allowed. Calls like `Skia.Color('#…')` are caught by the literal rule.
- **Never color alone.** Each color key has a distinct hue and a distinct shape, and card states differ in outline, lift or opacity as well as glow.
- **Glow never turns off.** No tier and no Reduce Motion setting removes card glow. Tiers trim only particles, shimmer and shake.
- **No live blur on cards.** Card glow comes only from the baked sprites. A Skia `BlurMask` is allowed only in one off hero moments outside the hand.
- **All animation goes through `useMotion()`.** No raw `withTiming` or `withSpring` config in components, so Reduce Motion behaves the same everywhere.
- **Per frame motion runs in worklets.** React state never drives frames (AGENTS.md rule).
- **Tokens and DESIGN.md move together.** `tokens.ts` and `docs/DESIGN.md` change in the same commit, guarded by the drift test.
- **Import direction.** `render/` and `ui/` import tokens from `@/ui/theme`, never call `apply`, and never import `bots/` (spec 0001, rule 2). `Card` and its children never import Skia, which keeps card tests free of Skia mocks.
- **Originality.** No borrowed names, logo shapes or the classic four primaries (checklist below).

### Originality checklist (goes into DESIGN.md)

1. No red, yellow, green and blue four color set, and no card color within 20° of hue of those primaries at the same time.
2. No white oval or tilted ellipse in the card center, and no black border with a white inner field.
3. No user visible use of "Skip", "Reverse", "Wild" or "Draw Two" (AC-15).
4. The logo and card back use only the BLITZ! wordmark, with no lettering style, lightning badge or color quad borrowed from an existing card game.
5. Action icons are drawn for this game: Block, Flip, Prism and Bomb each have a glyph not copied from an existing card game.
6. Impeccable `critique` names no resemblance to an existing product as a finding, or each one is fixed.

### Security model

No user data, network or permissions. Supply chain only: **you** read each community skill before installing it. Install Impeccable as a skill only (`npx skills add pbakaus/impeccable`), with no edit hook, and add `.impeccable/config.json` with `{ "telemetry": false }`. Fonts are SIL OFL, Phosphor is MIT and `react-native-svg` is MIT; list them in `docs/DESIGN.md` for the store credits (#19).

### Configuration required

No new environment variables or secrets. New dependencies via `npx expo install`: `react-native-svg`, `phosphor-react-native`, `@expo-google-fonts/chakra-petch`, `@expo-google-fonts/inter`. `expo-splash-screen` is already installed. Add the dev dependency `yaml` for the drift test. At install, confirm that each package resolves for SDK 58, runs in Expo Go, and that Phosphor supports importing a single icon.

Jest setup: Reanimated's official Jest setup, Skia's official Jest mock (only for `effects/` tests), and a `@sentry/react-native` mock. Card tests need only the `react-native-svg` render.

### Critical test scenarios

- Happy path: Maestro opens the gallery in a development build of Expo Go, finds `card-0` and taps the `primary` button by `testID`. Verifies **AC-3**, **AC-6**, **AC-8**, **AC-13**.
- Card labels: render all 106 card ids. Each has the expected spoken label, corner shape and role. Verifies **AC-3**, **AC-8**, **AC-15**.
- States: each state renders the `cardState` outline, lift and opacity. Verifies **AC-4**.
- Glow fallback: mock `Skia.Surface.Make` to return null. Cards render with the shadow glow and Sentry is called once. Verifies **AC-5**.
- Drift: change one token color without touching `DESIGN.md`, and the drift test fails. Verifies **AC-2**.
- Lint: a `'#fff'`, `` `rgba(0,0,0,${a})` `` or `'white'` in `src/ui/Button.tsx` fails `pnpm lint`. Verifies **AC-1**.
- Reduce Motion: with `useReducedMotion` mocked true, `useMotion().timing('slow')` lasts 160 with `ReduceMotion.Never`, and `useEffects().particleBudget` is 0. Verifies **AC-9**, **AC-10**.
- Tier: synthetic frame gaps. 3 bad windows drop the tier to `low` with one breadcrumb. 1 bad window does not. A single 2 s gap is ignored. Verifies **AC-10**.
- Font failure: mock a font load error, and the splash hides within 3 s with the system font and no crash. Verifies **AC-11**.
- Theme swap: `CardBack` and `TableBackground` pick up the throwaway theme's colors. Verifies **AC-12**.
- Contrast: every pair in *Accessibility contract* is at least 4.5:1. Verifies **AC-8**.
- Banned names: the full gallery tree has no match. Verifies **AC-15**.
- Perf (manual): a 30 s stress scene on the iPhone 11 via `pnpm start:go:perf`, with jank under 1%, recorded in `verify.md`. Verifies **AC-5**, **AC-13**.

## Build plan

Skateboard: get one real glowing card on your phone first, then grow the set.

1. **Foundations.** Install the dependencies and the Jest setup. **Human step:** you read, then install, the four skills. Run `/impeccable init` to write `docs/PRODUCT.md` (platform `adaptive`, the custom game UI commitment, the audience), and add the telemetry off config. Satisfies **AC-2**.
2. **Tokens, names, theme, motion, fonts.** Write `src/ui/theme/` (tokens, names, theme, `useMotion`, `useAppFonts`). Wire fonts into root `_layout.tsx` with the splash held and the 3 s fallback. Migrate `_layout.tsx` and `index.tsx` to tokens and `GameText`. Add the color ESLint block and the contrast test. Satisfies **AC-1**, **AC-8**, **AC-9**, **AC-11**, **AC-12**, **AC-15**.
3. **Skateboard slice on device.** Build `bakeGlowSprites`, `CardGlow`, `Card` (`md`, number faces, `rest`), `TableBackground` and the gallery route with `JankMonitor` and its redirect. Check it on the iPhone 11 in perf mode. Satisfies **AC-3**, **AC-5**, **AC-13**.
4. **Full card set.** Add all faces and icons, the face layout rules, `sm`/`lg` sizes, the four states, `chosenColor`, `CardBack`, roles and labels, plus the 106 card, states and glow fallback tests. Satisfies **AC-3**, **AC-4**, **AC-5**, **AC-8**, **AC-15**.
5. **UI components.** Build `Button`, `Panel`, `BlitzMeter`, `PlayerChip`, `Badge` and `Icon`, each in the gallery with `testID`s, plus a Maestro flow over the gallery. Satisfies **AC-6**, **AC-7**, **AC-8**.
6. **Effects, tiers, stress proof.** Build `useEffects`, `ParticleLayer` (promoted from the spike), the tier downgrade with its breadcrumb, and the stress scene with the throwaway theme toggle. Run the 30 s iPhone check and record it in `verify.md`. Satisfies **AC-9**, **AC-10**, **AC-12**, **AC-13**.
7. **DESIGN.md and originality.** Run `/impeccable document`, pin the frontmatter keys, and add art direction, names, tier rules, the originality checklist and licenses, plus the drift and banned names tests. **Human step:** you take gallery screenshots on the iPhone, run Impeccable `critique` and `audit` on them, fix or waive P0 and P1, and sign off. Satisfies **AC-2**, **AC-14**, **AC-15**.

## Consequences

**Positive**:
- #5 Match table and every later screen get ready cards, controls, tokens and motion, so no screen invents its own look.
- Glow costs nothing per frame, layers correctly in a fanned hand, and needs no shared position plumbing.
- Shapes per color, plain names, roles and capped text scaling make v1 more accessible before the deferred Accessibility pack.
- `DESIGN.md` plus Impeccable gives every future agent and designer one written system for this and later titles.
- The theme seam lets #16 add table themes and card backs without touching components.

**Negative / tradeoffs**:
- A tinted image glow can't animate its shape (for example a growing halo). Only its opacity animates, and anything else needs a hero only `BlurMask`.
- `tintColor` gives each glow one flat color, so Prism glows white (or its chosen color), not as a gradient.
- Two places describe tokens (`tokens.ts` and `DESIGN.md`), kept in step by a test and a habit, not by codegen. Impeccable may reshape the frontmatter on a later `document` run, which needs a manual repin.
- Reduce Motion is read at launch, so changing it mid session takes effect on the next launch.
- The 60fps proof runs in Expo Go perf mode on an iPhone 11. That isn't a release build, and the reference Android isn't measured, so "done when" is met only provisionally.
- Impeccable's native support is alpha, and its detector, live mode and hooks are web only, so it reviews screenshots and source rather than the running app.
- Starting hex, motion and state numbers are picks, not yet tuned on device, so expect a tuning pass in the gallery.

**Neutral**:
- The render spike stays until its own Android check (spec 0001). `ParticleLayer` copies its particle code rather than moving it.
- Presentation durations per engine event stay with #5, the wild color picker and layout too. Haptics and sound stay with #13, and the app icon with #19.
- `danger` (bomb glow) and magenta are both warm pinks. The Bomb's distinct icon and its lack of a color shape carry the difference, so check this in the gallery.

## Follow-up

- [ ] **Android reference check (deferred to #20 Build & release pipeline, 2026-12-02: no Android device yet)**: run the gallery stress scene on a ~2021 mid range Android (spec 0001 reference) in a preview build, and record it in `verify.md`. If it fails, tune `effects.low` first, never the card glow.
- [ ] **AGENTS.md (`/sync`)**: add `impeccable`, `expo-animation`, `game-ui-ux` and `mobile-app-ui-design` to `## Agent skills`. Add the rules: "colors only from `@/ui/theme`", "UI text uses `GameText`", "animation goes through `useMotion()`", "`tokens.ts` and `docs/DESIGN.md` change together".
- [ ] **Declined during discovery**: Figma Dev Mode MCP (needs a paid seat for the desktop server, tiny free quota) and Google Stitch (React Native output unconfirmed). Add both to the `Declined:` line, and revisit if the budget allows.
- [ ] **#5 Match table**: consumes `Card` (states, `chosenColor`, `testID` scheme), `PlayerChip`, `BlitzMeter` and `JankMonitor`. It owns layout, the wild color picker and event durations.
- [ ] **#16 Profile, XP & unlocks**: new table themes and card backs plug into `theme`, with no component changes expected.
- [ ] **Deferred Accessibility pack**: builds on the shapes per color and the 1.3× cap.
- [ ] **#19 Store listing**: credit the OFL fonts and Phosphor (MIT).
