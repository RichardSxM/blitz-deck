---
name: Blitz Deck
description: An original neon arcade card game. Dark neon sign cards glowing on a deep indigo grid.
colors:
  card.a.base: "#ff2bd6"
  card.a.dim: "#ff2bd659"
  card.b.base: "#22e4ff"
  card.b.dim: "#22e4ff59"
  card.c.base: "#b6ff2e"
  card.c.dim: "#b6ff2e59"
  card.d.base: "#ffb020"
  card.d.dim: "#ffb02059"
  prism.stops.0: "#ff2bd6"
  prism.stops.1: "#22e4ff"
  prism.stops.2: "#b6ff2e"
  prism.stops.3: "#ffb020"
  prism.edge: "#ffffff"
  bomb.core: "#fff4e0"
  bomb.glow: "#ff4d5e"
  ui.ink: "#edebff"
  ui.inkDim: "#9c97c9"
  ui.surface: "#120d2e"
  ui.surfaceEdge: "#6c5cff"
  ui.cardBody: "#0e0a22"
  ui.focus: "#ffffff"
  ui.success: "#5cffb0"
  ui.warn: "#ffe14d"
  ui.danger: "#ff4d5e"
  looks.cardBack.blitz.body: "#0e0a22"
  looks.cardBack.blitz.frame: "#8b7bff"
  looks.cardBack.blitz.logo: "#8b7bff"
  looks.cardBack.circuit.body: "#062530"
  looks.cardBack.circuit.frame: "#22e4ff"
  looks.cardBack.circuit.logo: "#22e4ff"
  looks.cardBack.afterglow.body: "#1c0628"
  looks.cardBack.afterglow.frame: "#ff2bd6"
  looks.cardBack.afterglow.logo: "#ff2bd6"
  looks.cardBack.arcadeToken.body: "#0b1306"
  looks.cardBack.arcadeToken.frame: "#b6ff2e"
  looks.cardBack.arcadeToken.logo: "#b6ff2e"
  looks.table.neonGrid.bg: "#0b0820"
  looks.table.neonGrid.bgCenter: "#140f38"
  looks.table.neonGrid.grid: "#7c6cff21"
  looks.table.neonGrid.vignette: "#0000008c"
  looks.table.rooftop.bg: "#0b0820"
  looks.table.rooftop.bgCenter: "#0d0824"
  looks.table.rooftop.grid: "#ff2bd61f"
  looks.table.rooftop.vignette: "#0000008c"
  looks.table.deepTide.bg: "#020f14"
  looks.table.deepTide.bgCenter: "#07363f"
  looks.table.deepTide.grid: "#22e4ff1f"
  looks.table.deepTide.vignette: "#0000009e"
  looks.table.copperLounge.bg: "#120603"
  looks.table.copperLounge.bgCenter: "#36180a"
  looks.table.copperLounge.grid: "#ffb0201a"
  looks.table.copperLounge.vignette: "#0000008c"
  galleryAlt.table.bg: "#04161a"
  galleryAlt.table.bgCenter: "#0a2e33"
  galleryAlt.table.grid: "#22e4ff1f"
  galleryAlt.table.vignette: "#0000009e"
  galleryAlt.cardBack.body: "#061417"
  galleryAlt.cardBack.frame: "#5cffb0"
  galleryAlt.cardBack.logo: "#5cffb0"
  neutral.white: "#ffffff"
  neutral.black: "#000000"
  tutorial.scrim: "#0b0820b3"
  toggle.onColor: "#6c5cff"
typography:
  families:
    display: "Chakra Petch"
    ui: "Inter"
radius:
  card:
    sm: 6
    md: 10
    lg: 14
  button: 14
  panel: 18
  chip: 999
spacing: [2, 4, 8, 12, 16, 24, 32, 48]
---

# Design System: Blitz Deck

The code twin of this file is `src/ui/theme/tokens.ts`. The frontmatter above mirrors it exactly, and the drift test (`src/ui/theme/__tests__/designDrift.test.ts`) fails if they part ways. Change both in the same commit. The decision record is [spec 0003](specs/0003-design-system-neon-ui/index.md). Product context lives in [PRODUCT.md](PRODUCT.md).

All sizes here are **design units**: the 390 × 844 portrait design space, scaled to the screen by `useScale()`.

## Overview

**Creative North Star: "The Neon Sign Arcade"**

Every card is a small neon sign hanging in a dark arcade. The body is nearly black, the outline is a glowing tube in the card's color, and the numeral or icon burns in that same color. Around it sits a soft halo of light. The table is a deep indigo room with a faint grid on the floor and darkness pooling at the edges. Nothing else competes: the cards are the light sources, so your eye always lands on them.

The look is clean and crisp, not cluttered. Vectors stay sharp, edges stay saturated, and there is generous empty space between things. Glow is the material, not decoration: it says "this is alive, this is yours to play". It never turns into frosted glass, live blur or soft gradients on the cards.

Speed shapes every choice. Under a 6 second shot clock you must read color, number and action at a glance, mid swipe, on a phone in your hand. So each color also carries its own shape, each state changes the outline, lift or opacity, and type stays big and blunt.

**Key Characteristics:**
- Four card colors (Magenta, Cyan, Lime, Amber) that are never the classic four primaries.
- One shape per color (diamond, circle, triangle, square), so color is never the only cue.
- Glow baked once into images, so it costs nothing per frame and layers correctly in a fanned hand.
- Custom game UI on both platforms. Never iOS HIG or Material styling.

## Colors

A night palette: four saturated neon hues over layered indigo darks, with a cool lavender ink for text.

### Primary (the four card colors)
- **Hot Magenta** (`card.a.base`), shape: diamond. Also the `blitz` button and the lit cells of the Blitz Meter.
- **Electric Cyan** (`card.b.base`), shape: circle. Also the `primary` button and the active player marker.
- **Acid Lime** (`card.c.base`), shape: triangle.
- **Sodium Amber** (`card.d.base`), shape: square.

Each has a `dim` twin at 35% alpha (`card.<key>.dim`), used as the fill a pressed button floods with.

### Special cards
- **Prism** (`prism.stops`, `prism.edge`): Prism icons are stroked with a gradient through all four card colors. Its outline and glow are white (`prism.edge`) until a color is chosen, then they take that color and its shape.
- **Bomb** (`bomb.core`, `bomb.glow`): a hot cream core inside a red pink glow. The Bomb has no color shape. Its glow is close to Magenta, so the distinct icon and the missing shape carry the difference.

### Neutral (UI)
- **Lavender Ink** (`ui.ink`): all primary text. **Dusk Ink** (`ui.inkDim`): secondary text.
- **Indigo Surface** (`ui.surface`) with **Violet Edge** (`ui.surfaceEdge`): panels, chips, button rest fill, meter cell borders.
- **Card Body** (`ui.cardBody`): the near black inside every card, and the label color on filled badges.
- **Focus** (`ui.focus`), **Success** (`ui.success`), **Warn** (`ui.warn`), **Danger** (`ui.danger`): system states and badge tones.
- `neutral.white` and `neutral.black` exist only for drawing (the white glow sprites that get tinted, transparent fills). Never use them as a UI color.

### Theme (swappable)
The active look is one card back plus one table, composed by `composeTheme(back, table)` (spec 0015). `looks.cardBack.<id>` holds a back's `body`, `frame` and `logo`; `looks.table.<id>` holds a table's `bg`, `bgCenter`, `grid` and `vignette`. The defaults are the **BLITZ!** back (`blitz`) and the **Neon Grid** table (`neonGrid`), drawn in code. **Circuit**, **Afterglow** and **Arcade Token** (backs) and **Rooftop**, **Deep Tide** and **Copper Lounge** (tables) are unlocked by level; each draws baked art: an SVG source in `assets/art/src/` (`back-<id>.svg`, `table-<id>.svg`), rendered by `pnpm bake:art` to PNGs at 1x, 2x and 3x in `assets/art/backs/` (120 by 168 at 1x, the `lg` card, scaled down for `md` and `sm`) and `assets/art/tables/` (390 by 844 at 1x). A look's optional `image` points at its PNG. A back with art draws the image over the whole card on its `body` color. A table with art draws the image cover fit (it fills the screen and crops at the edges, so the important art stays away from them) in place of the gradient and grid, with the `vignette` and the 4+ edge flash on top. Their colors match the art and fill in while it loads: `bg` is the darkest ground, `bgCenter` the middle where the piles sit, and the contrast test checks ink and inkDim on both. The art follows the locked concepts in `docs/specs/0015-profile-xp-unlocks/art-concepts.html`: every tube has a white hot core and a soft halo, and each table keeps its middle calm. The equipped back shows wherever a card back shows; the equipped table shows only on the match and tutorial tables, and every other screen keeps Neon Grid. `galleryAlt` is a throwaway teal look that exists only in the Design Gallery to prove the seam.

### Named Rules
**The Colors Live In One Place Rule.** Every color comes from `@/ui/theme`. ESLint rejects hex, `rgb()`, `hsl()` and named color literals anywhere else in `src/ui`, `src/render` and `src/app`. `transparent` is the one exception.

**The Never Color Alone Rule.** Any meaning carried by hue is also carried by shape, outline, lift, opacity or text. This holds for card colors, card states, the active player and every status.

**The Contrast Floor Rule.** Every text and surface pair (ink and inkDim on surface, card body and each table; button labels on surface; badge labels on each tone) is at least 4.5:1. The contrast test enforces it.

## Typography

**Display Font:** Chakra Petch 600 and 700 (system font fallback)
**UI Font:** Inter 400 and 600 (system font fallback)

**Character:** Chakra Petch is squared off and techy, like lettering on an arcade cabinet. It carries numerals, the BLITZ! wordmark and headings. Inter is calm and very legible at small sizes, and its tabular figures keep counts from jumping.

### Hierarchy
- **Hero** (Chakra Petch 700, 48): one big moment per screen, such as a result.
- **Title** (Chakra Petch 700, 32): screen titles.
- **Heading** (Chakra Petch 600, 22): section and panel headings, the `blitz` button label.
- **Body** (Inter 400, 16): running text.
- **Label** (Inter 600, 14): buttons, chips, badges.
- **Caption** (Inter 400, 12): small supporting text.
- **Card numerals** (Chakra Petch 700): 26 on `sm`, 46 on `md`, 74 on `lg`, and 13 in the corners.

### Named Rules
**The One Text Component Rule.** UI text always goes through `GameText`. It reads sizes from the type scale and caps OS text scaling at 1.3 times. Card glyphs and HUD counts pass `fixed` and do not scale at all, so the table layout never breaks.

**The Glowing Label Rule.** Neon text gets a `textShadow` glow in its own color (radius 4, 8 or 12 by card size). Never a blurred view. `GameText` pads glowing text by its glow radius and cancels that with a negative margin, because iOS clips a text shadow to the text's own box and would otherwise draw a hard rectangle.

## Layout

Portrait only. Layouts are drawn in the 390 × 844 design space and scaled to the device by `useScale()`, inside the safe areas.

Spacing uses one step scale: 2, 4, 8, 12, 16, 24, 32, 48 (`space[0]` to `space[7]`). Leave real breathing room between elements: empty dark space is part of the look, and it lets the glow read.

Every interactive control has a hit area of at least 44 × 44, using `hitSlop` when the drawn control is smaller.

Cards come in three sizes, all 5:7: `sm` 44 × 62 (opponents, piles at a glance), `md` 76 × 106 (your hand), `lg` 120 × 168 (focus moments).

On the match table (spec 0004), your hand holds up to `hand.rowMax` (12) cards in one fanned row before it splits into rows `hand.rowGap` (40) apart, every card keeps a tappable strip of at least `hand.minStrip` (20), and the hand dims to `hand.idleOpacity` (0.85) off turn. Opponent fans show at most `opponent.maxBacks` (7) backs.

In Blitz (spec 0007) a sideways move of `hand.slideStart` (12) on a playable card starts a chain slide, and lifting more than `hand.cancelDrop` (36) below the lowest hand row's center cancels it. Your Blitz Meter sits beside BLITZ! above your hand; each rival's meter is a pip strip on its chip.

## Elevation & Depth

There are no drop shadows. Depth comes from light: things that matter glow, and things that do not sit dark.

- **Card glow** is a white halo painted once at startup into three small images (one per card size, blur sigma 4, 8 and 12, padded by twice the sigma). Each card shows its image behind its body, tinted to its glow color, with its opacity set by the card state. If baking fails, cards fall back to a native shadow glow and Sentry gets a report.
- **Button glow** is a colored `boxShadow` in the tube color that flares on press.
- **Lift** is the one positional depth cue: a `selected` card rises 14 and grows to 1.06.
- **The table** is a radial gradient (`bgCenter` in the middle to `bg` at the edges), a faint grid every 32, and a dark vignette. It is drawn in one retained Skia canvas behind everything.

### Named Rules
**The Glow Never Turns Off Rule.** No effects tier and no Reduce Motion setting removes card glow. Tiers only trim particles, grid shimmer and screen shake.

**The No Live Blur Rule.** Card glow comes only from the baked images. A Skia `BlurMask` is allowed only for a one off hero moment outside the hand.

## Shapes

Corners are rounded but firm: cards 6, 10 and 14 by size, buttons 14, panels 18, chips fully round. Outlines are thin neon tubes: 1.5 at rest, 2.5 when selected or pressed and 3 when playable, never heavy borders. A playable card also sits raised 6, so legal cards stand out by position, not by glow or motion alone.

The four color shapes are simple solid marks on a 12 × 12 grid: a diamond (Magenta), a circle (Cyan), a triangle (Lime) and a square (Amber).

Card icons are drawn for this game, on a 48 × 48 grid, stroked as neon tubes with round caps and joins and no fill:
- **Block**: a hexagon gate with a bar across it.
- **Flip**: two opposed arrows on parallel lanes.
- **+2**: two stacked cards with a plus.
- **Prism**: a faceted crystal (flat top, crown facets, pointed base), stroked with the four color gradient.
- **Bomb**: a round body with a shine, a squared cap on top, a curling fuse and a spiky spark. It should feel dangerous, not cute.

Never draw a beam entering a triangle with a fan of rays leaving it (a famous album cover), and never let a straight stem leave a circle on a diagonal (it reads as the ♂ symbol). Both were caught and redrawn in the first Impeccable critique.

Each icon has a wide faint tube under the main stroke, which is its glow.

## Components

### Card (signature component)
A neon sign on a near black body (`ui.cardBody`) with an outline in the card's color.
- **Face layout**: on `md` and `lg`, corner marks sit top left and bottom right (the bottom one turned 180°). Each mark is the face label (a digit, "+2", or a small icon) above the color shape. The center holds one big glyph. On `sm` there are no corners: the big glyph sits above a small color shape. Prism +4 shows the Prism icon with "+4" under it, in the center and in both corners, because in a fanned hand the corner is all you see. 6 and 9 are underlined so they never swap when a card lies rotated.
- **Glow color**: the card color; Prism white (or its chosen color); Bomb `bomb.glow`; the back uses the theme frame.
- **Back**: a tilted BLITZ! wordmark glowing inside a thin neon frame, every color from the active theme.
- **States** (each differs by more than color):

| State | Outline | Glow | Body opacity | Lift | Scale |
|---|---|---|---|---|---|
| `rest` | 1.5 | 0.55 | 1 | 0 | 1 |
| `playable` | 3 | 0.9, pulsing to 1.0 | 1 | 6 | 1 |
| `selected` | 2.5 | 1.0 | 1 | 14 | 1.06 |
| `disabled` | 1 | 0.2 | 0.45 | 0 | 1 |

- **Chain hint** (Blitz, spec 0007): on your turn, a playable card that can start a chain of 2 or more adds a dashed "linked" tube in its own color, `chain.hintGap` (4) outside its outline, `chain.hintStroke` (1.5) thick, with its glow. It rides the card's lift. The dashes are the second cue: they read as links, not just more light. Never shown in Classic, off turn, or while a chain is being collected.
- **Accessibility**: role `button` when playable or selected, otherwise `image`. It speaks its name ("Cyan 7", "Magenta Block", "Prism plus 4", "Prism, Cyan chosen", "Face down card"). Face up cards use `testID` `card-<id>`. In Blitz, hand cards offer chain actions: "Start chain" on a starter, "Add to chain" on a card that extends the chain, "Play chain" and "Cancel chain" on collected cards. The chain is announced as it grows ("Chain, 3 cards").

### Buttons
A neon tube outline with a glowing label. On press it flares (glow 0.55 to 1.0, outline 1.5 to 2.5), floods with its dim tint and shrinks to 0.96, all on the UI thread.
- **Primary** (height 52): Cyan tube and label.
- **Secondary** (height 48): Violet Edge tube, Lavender Ink label.
- **Icon** (height 44, round): Violet Edge tube, a Phosphor icon, and a required spoken label.
- **Blitz** (height 68): Magenta tube, Chakra Petch 700 label with wide letter spacing, and a slow pulse. On the match table it glows steady when lit, holds its press flare when armed (and reports itself as selected), pulses only while your late call window is open, and then a Magenta ring drains around it until the window closes.
- **Disabled**: 0.4 opacity, and it reports itself as disabled to screen readers.
- Labels stay on one line and shrink to no less than 0.8 to fit.

### Panel
Indigo Surface with a 1 unit Violet Edge and an 18 radius. No blur, no shadow. An optional Chakra Petch heading.

### Blitz Meter
A row of segments, one per step up to the match's `meterMax`. Cells light Magenta one by one (staggered 40 ms), the bar's glow rises with the fill, and it pulses when full. When one of your chains lands, the bar plays one beat of that full pulse. Screen readers hear "Blitz meter, 3 of 5" with a progress value. Shown in Blitz only; Classic has no meter.

### Character Emblem (spec 0008)
A round badge for a character: a ring in the character's color, its Phosphor icon filled inside, and a soft glow baked in (a static shadow, no animation). Sizes: 20 on chips, 24 on the info card, 28 beside your meter, 32 on the Home tile, 40 on the cut in banner. `dim` lowers it when the power cannot fire. Always hidden from screen readers; the element it sits in names the character.

| Character | Power | Color | Icon | One line |
|---|---|---|---|---|
| Random | (a surprise) | Ink | Shuffle | A surprise every match |
| Frostbyte | Freeze | Cyan | Snowflake | Skip a rival's next turn |
| Ember | Wildfire | Amber | Fire | Burn up to 2 cards of the active color |
| Glitch | Steal | Magenta | HandGrabbing | Take a rival's meter |
| Aegis | Shield | Lime | ShieldChevron | Bounce the next stack and block powers |

### Character picker (spec 0008)
On Home, a small **character tile** sits at the end of the Mode row: your emblem and the character's name, one line caption under the row with the power's one liner. In Classic the tile dims (0.45) and is disabled at the same size, and the caption reads "Characters are Blitz only". Tapping it opens a form sheet (detents 60% and full, grabber, 24 corner radius) with five radio rows, Random first, each at least 44 tall: emblem, name, power and its one liner. A tap picks and closes.

### Fire Control and aim mode (spec 0008)
Your emblem sits left of your Blitz Meter. When the meter is full and the power can fire, the pair becomes one button ("Fire Freeze"). A tap enters **aim mode** and sends nothing: an aim bar shows the prompt ("Freeze, choose a rival"), Back, and for Shield and Wildfire a confirm button ("Shield up", "Burn"). Valid rival chips glow in the power's color and become buttons; the rest dim to 0.4. Wildfire picks cards in your hand, up to the limit; cards that cannot burn dim. A full meter that cannot fire stays dim, and a tap shows its reason above it for 1500 ms ("No rival to hit").

### Player Chip
A round pill with the player's name and card count. The active player gets a thicker Cyan outline, a glow and a turn marker, so whose turn it is never reads by color alone. The name scales and truncates; the count stays fixed in Inter tabular figures.

In Blitz a rival's chip adds a **pip strip** under the name: `meterMax` pips of `chain.pip` (6), `chain.pipGap` (3) apart. Lit pips are filled Magenta with a small glow, the rest are hollow Violet Edge rings, so the fill reads by shape too. The strip pulses while full and plays one beat when that rival's chain lands. The label adds the meter: "Volt, Aggro, 5 cards, meter 3 of 5, their turn".

With characters (spec 0008) a chip shows the seat's emblem (20) before the name, and its label adds the character and power and any status: "Volt, Aggro, Frostbyte, Freeze, 5 cards, meter 3 of 5, shielded, their turn". Statuses draw over the chip:

- **Ice crust** (frozen): a Cyan edge with an inner frost glow and a small snowflake at the top right corner, until the skip. Your own ice runs along your hand's top edge instead.
- **Hex ring** (shielded): a Lime hexagon outline with a wide soft stroke behind it, around the chip, until the shield goes. Your own ring sits around your meter.

In Blitz the active seat's chip also wears the **clock ring** (spec 0010, see Shot Clock below), just outside its edge. The stack alert ring sits one step further out, so both can show at once.

A long press (400 ms) on a rival's chip opens its **info card** below it: emblem, name, character and power, and the one liner, edged and glowing in the character's color. It closes on release or after 3 s. Screen readers get the same facts from the chip's label. Classic chips are unchanged.

### Toggle (spec 0014)
An on and off row for settings: the label on the left, a neon tube switch on the right, and the whole row (at least 44 tall) is the hit target. Never a system switch. Values live in `toggle`.

| Piece | Value (`toggle`) | What you see |
|---|---|---|
| Tube | `trackWidth` 52, `trackHeight` 30, fully round | On: a `toggle.onColor` tube with its glow. Off: a `ui.inkDim` tube at `offOpacity` 0.6, no glow. |
| Thumb | `thumbSize` 22 | On: filled `toggle.onColor` at the right, glowing. Off: `ui.inkDim` at the left. |

- The state never reads by color alone: the thumb's side and the glow change too.
- The thumb slides on the UI thread with the `snappy` spring; under Reduce Motion it moves with `quick` timing instead.
- Role `switch` with its checked state, and the label as its spoken name. The toggle plays no sound itself; the screen using it plays the `tap` cue after the change.

### Settings sheet (spec 0014)
A `GearSix` icon button (Ink Dim, 44 square) sits in Home's top right corner inside the safe area and opens Settings as a form sheet like the character picker (detents 60% and full, grabber, 24 corner radius). On Indigo Surface: the title "Settings" with a round close button, then labelled groups in the `ChoiceChips` section label style: **Sound** (three Toggles), **Help** (How to play), **About** (Privacy policy and Terms of use, shown only once their pages exist), and a small Ink Dim version caption at the bottom. Row groups sit in a Panel style box: Indigo Surface, a 1 unit Violet Edge and the `panel` radius.

### Badge
A small filled pill in one of four tones (`brand` is the theme frame, then success, warn, danger), with Card Body text on top. One line, at most 160 wide.

### Icons
Phosphor icons, each imported on its own: Pause, Play, X, ArrowLeft, GearSix, SpeakerHigh, SpeakerSlash, ArrowClockwise, Question, Trophy, and for characters Shuffle, Snowflake, Fire, HandGrabbing, ShieldChevron. Card icons are our own (see Shapes) and never come from Phosphor.

## Motion

All animation goes through `useMotion()`, never a raw `withTiming` or `withSpring` config. Per frame motion runs in worklets on the UI thread; React state never drives frames.

| Duration | ms | Use |
|---|---|---|
| `instant` | 90 | Press in |
| `quick` | 160 | Small state changes, meter cells |
| `base` | 240 | Press out, standard transitions |
| `slow` | 400 | Pulses (playable card, blitz button, full meter) |
| `hero` | 700 | Big one off moments |

| Spring | Damping | Stiffness | Feel |
|---|---|---|---|
| `snappy` | 20 | 320 | Tight, almost no overshoot |
| `bouncy` | 12 | 220 | Playful overshoot |
| `gentle` | 26 | 140 | Soft settle |

**Reduce Motion** (read at launch): every duration is capped at 160 and every spring becomes a `quick` timing with no overshoot. Things still move with short fades instead of snapping. Particles, grid shimmer, screen shake and the playable pulse stop. Game timing never changes.

## Effect Tiers

| Tier | Particles | Grid shimmer | Screen shake |
|---|---|---|---|
| `high` (start) | 300 | on | on |
| `low` | 120 | off | off |

Every session starts on `high`. `JankMonitor` counts frames over 20.67 ms in windows of 120 frames, ignoring gaps over 500 ms (the app was in the background). If more than 10% of frames are janky in 3 windows in a row, the tier drops to `low` for the rest of the session, and Sentry gets a breadcrumb. Under Reduce Motion every budget is zero or off. Card glow is never part of a tier.

Particles are neon dust drifting up the table, drawn as one Skia Atlas call.

### Chain feedback (spec 0007)

Every play of 2 or more cards escalates by tier. It starts as the chain's last card leaves your hand (inside the flight budget, so it never adds settle time) and plays in event order.

| Chain | Callout | Scale (`chain.calloutScale`) | Tint | Meter beat | Particles (`chain.particleShare` of the win burst) | Edge flash |
|---|---|---|---|---|---|---|
| 2 cards | COMBO x2 | 1.0 | Cyan | yes | none | no |
| 3 cards | COMBO x3 | 1.25 | Amber | yes | 0.35, a spark from the discard | no |
| 4 or more | BLITZ CHAIN xN | 1.5 | Magenta | yes | 1.0, the largest burst | yes |

- Your callouts rise from the discard and pop in with the `bouncy` spring; a rival's rise from its chip at `chain.opponentScale` (0.6) of the scale and particle count. Size and words escalate with the tint, so the tier never reads by color alone.
- The **edge flash** ramps the table vignette to Hot Magenta (`chain.edgeFlashPeak` 0.7) and back over `chain.edgeFlashMs` (200). It is one retained Skia layer whose opacity runs on the UI thread.
- The burst never exceeds the win burst's count for the current tier. Callouts are announced politely (queued), with the rival's name when it is not yours.
- **Reduce Motion**: every tier is a short fade in place. No pop, no rise, no particles, no flash. The meter beat stays (it is a fade).
- A chain's cards leave `chain.stagger` (90) ms apart, the same value the runner budgets with.

### Blitz Powers (spec 0008)

Every fire, yours or a rival's, plays in the `powerFired` budget (1000 ms): the cut in, then the landing.

| Moment | Time (`powerFx`) | What you see |
|---|---|---|
| Cut in banner | `cutInMs` 500 | A band across the table at the turn banner's height, edged and glowing in the character's color, with the emblem (40) and the power in caps ("FREEZE!"). It slides in from the left, holds, and leaves to the right, skewed a little. |
| Freeze lands | `effectMs` 500 | The ice crust forms on the target's chip (or your hand's top edge). |
| Wildfire lands | `effectMs` 500 | The burned cards fly from the hand to the discard in an Amber flame wash, shrinking as they tuck under the top card. |
| Steal lands | `effectMs` 500 | `powerFx.cells` (5) Magenta cells arc from the target's chip to the firer's meter, staggered. |
| Shield lands | `effectMs` 500 | The hex ring rises into place around the firer. |
| Freeze skip | `shatterMs` 300 | The ice shatters: `powerFx.shards` (8) shards fly out and fade, inside the skip's own budget. |
| Bounce | `bounceMs` 600 | The hex ring flashes and fades while a "+N" stack badge slides from the shielded seat to the next one. |

- Shards and streamed cells follow the effect tier: with no particle budget (Reduce Motion) there are no shards and a single cell. Everything runs on the UI thread.
- **Reduce Motion**: the banner fades in place, overlays fade without rising or growing, and flights jump to their landing point and fade. Same budgets.
- Each fire is announced politely: "Volt fired Freeze at you", "You fired Wildfire".

### Slam-In (spec 0009)

When a played card's twin (same color and number) sits in a hand, a slam window opens for 1.2 s once the card lands. Values live in `slamFx` and the words in `slamWords`.

| Moment | Value (`slamFx`) | What you see |
|---|---|---|
| Window ring | `ringGap` 16, `ringStroke` [2, 4] | A thin rounded ring outside the active color ring drains around the discard from open to close, on the UI thread. Quiet on every window (`quietOpacity` 0.35, stroke 2). It freezes on pause. |
| You hold the twin | `loudPulse` [0.7, 1], `pulseMs` 300, `twinLift` 22 | The ring turns loud (stroke 4) in your twin's color and pulses. Your twin lifts 22, labelled "twin", with a pulsing ring in its own color. Also on your own turn. Nothing lights while the card is still landing. |
| SLAM! | `snapMs` 240, `shockReach` 70, `shockShare` 0.25 | "SLAM!" pops at the slammer (above your hand when it's you, with your time under it, "312 ms"). The card snaps from the slammer to the pile in 240 ms, and a shockwave ring bursts out of the pile with a few sparks (a quarter of the win burst). Every seat jumped over flashes "Skipped". All inside the `slamWon` budget (600 ms). |
| Too slow | `labelMs` 900 | Your twin springs back into the hand and "Too slow" shows for 900 ms: a late tap, or a held move that came first. |
| Held move | `heldLift` 30, `heldOpacity` 0.6 | A move made during a window waits lifted 30 above the hand, dimmed to 0.6, until the close. A held draw pulses the draw pile. If it applies, it flies as usual. |
| Slammed! | `labelMs` 900 | When a slam cancels your held move, the card drops back and "Slammed!" shows at your seat for 900 ms. |

- Words: "SLAM!", "Too slow", "Slammed!", "Skipped", and "Slams" on the result panel (Blitz only).
- Screen readers: the twin's label ends in "twin" and offers a "Slam" action. "Slam window, you hold the twin" is announced once per window. Outcomes are announced politely: "Volt slammed", "You slammed, 312 milliseconds".
- Sparks follow the effect tier's particle budget.
- **Reduce Motion**: the ring still drains and the twin still lifts, with no pulse. The SLAM! pop, the snap and the shockwave become short fades in place (the snapped card fades in on the pile). Same budgets.

### Shot Clock (spec 0010)

Every Blitz turn runs a 6 s clock, and a playable drawn card gets 3 s. Values live in `clockFx` and the words in `names.clock`. Time left is read every frame on the UI thread from the runner's clock, so every clock visual freezes on pause and they never disagree. Nothing is drawn at the discard.

| Moment | Value (`clockFx`) | What you see |
|---|---|---|
| Chip ring | `ringGap` 3, `ringStroke` [2, 3.5], `calmOpacity` 0.8 | A stroke just outside the active seat's chip (yours too) drains from full at the turn's settle to empty at its deadline. Ink, stroke 2. Hidden while the turn settles, so it appears full. |
| Hand bar | `barHeight` [4, 7] | On your turn a bar along the top of your hand, under the BLITZ! row and above your ice, drains in step with your chip's ring. |
| Urgent (last 3 s) | `urgentPulse` [0.45, 1], `pulseMs` 1000 | The ring and the bar turn Warn Yellow, thicken (stroke 3.5, bar 7) and pulse once a second, the beat taken from the time left. A 3 s drawn decision is urgent from its start. |
| 3, 2, 1 | `digitSize` 44, `digitPopMs` 160, `digitPopScale` 1.35 | On your turn big Warn Yellow digits show centered just above the bar, each popping in. 0 never shows. |
| Time's up! | callout | Pops at the seat (above your hand when it's you), then the drawn card or the stack flies there. Warn tint. |
| Kept | callout | A drawn card kept at zero settles into the hand under "Kept". Calm Ink tint. |

- Words: "Time's up!", "Kept", and "Timeouts" on the result panel (Blitz only, only when above 0).
- Screen readers: one polite line per timeout ("Time's up, you drew 1", "Time's up, you took 4", "Kept", "Volt ran out of time"), and "3 seconds" once per deadline on your turn. A screen reader on at match start relaxes the Blitz clock to 15 s and 8 s for that match.
- Urgency is never color alone: the stroke thickens and the digits show.
- **Reduce Motion**: no pulse and no digit pop. The color, the thicker stroke and the digits stay.

### Hot Potato Bomb (spec 0011)

A lit bomb passes between players and blows on whoever holds it when its fuse runs out. Values live in `bombFx` and the words in `names.bomb`. Time left is read every frame on the UI thread from the runner's clock, so the fuse, the digits and the heat glow freeze on pause. Nothing is drawn at the discard.

| Moment | Value (`bombFx`) | What you see |
|---|---|---|
| Token | `tokenSize` 30, `tokenLift` 14, `fuseStroke` 2.5, `sparkSize` 6 | A dark disc with the Bomb glyph in `bomb.core`, glowing `bomb.glow`, sits above the holder's chip at its top right corner (rivals across the top, yours bottom left). Its bottom is 14 above the chip, so it clears the clock ring, the stack alert ring, the ice and the shield. A fuse ring around it burns from full to empty over the fuse, with a flickering cream spark at its burning end. Full and still, with no spark, during the "Bomb lit!" beat. |
| Flight | `flightMs` 350, `landPop` 1.3 | On a light the token arcs from the discard to the receiver once the Bomb card has landed; on a pass it arcs from the old holder's chip to the new one at once, beside play. The receiver's token stays hidden until the flight lands, then pops in from 1.3 and settles, so one token is ever on screen. |
| Last 5 seconds | `digitsMs` 5000, `digitSize` 24, `glyphUnderDigits` 0.3, `pulseScale` 0.14, `urgentHalo` 0.1 to 0.65 | Big cream digits 5, 4, 3, 2, 1 show on the token over a dimmed glyph, and the token pulses once per second (it grows 14% as each second begins, with a red halo behind it), beating with the fuse. They never show by your hand, so they never meet the Shot Clock's 3, 2, 1. 0 never shows; at 0 the pulse stops too. |
| Your hold | `heatOpacity` 0.28, `heatFloor` 0.45, `heatPulseMs` 1200 to 300 | A red pink heat glow rises from the bottom of your hand zone up to its top edge, behind your cards, below the clock bar. It breathes between 45% and full strength, quickening from a 1200 ms beat at a full fuse to 300 ms at 1 s left. Gone the frame the bomb leaves you. |
| Blast | `burstShare` 0.5, `shockReach` 80, `shockMs` 450, `shockStroke` 4 | At the holder's token: sparks (half the tier's particle budget, capped like the win burst) and a `bomb.glow` shockwave ring that spreads 80 past the token and fades in 450 ms. The token goes with the burst. |
| Flash and shake | `flashOpacity` 0.32, `flashMs` 120, `shakePx` 6, `shakeMs` 250 | A white flash over the table that peaks at 32% and is gone within 120 ms, once per blast (never more than 3 a second). The table shakes 6 side to side over 250 ms, only on the high effects tier. |
| Bomb lit! | callout | Pops at the receiver in Danger red, or "Bomb on you!" above your hand. The lit beat is 500 ms; the fuse starts after it. |
| Bomb on you! | callout | A pass that lands on you. A pass between rivals shows no callout. |
| BOOM! +4 | callout | Pops at the holder in Danger red as the token goes, then the drawn cards fly to the holder. Runs beside play: nothing waits for it, nothing it closes. |

- Words: "Bomb lit!", "Bomb on you!", "BOOM! +4", and "Blasts" on the result panel (Blitz only, only when above 0).
- Screen readers, politely: "Bomb lit on you, 18 seconds", "Bomb on you, 7 seconds", "Bomb lit on Volt", "Bomb passed to Volt", "Bomb, 5 seconds" once per hold, "Boom, you drew 4" and "Volt's bomb blew, drew 4". A pass between two rivals is not announced. The holder's chip label adds "holding the bomb". A screen reader on at match start doubles the fuse to 30 to 50 s for that match.
- Urgency is never color alone: the digits show and the ring empties.
- **Reduce Motion**: no flight (the token simply shows on the new chip), no token pulse (a steady halo instead) and no spark flicker. The heat glow holds steady and grows stronger as the fuse burns (`heatFloor` to full), so the cue never relies on motion. The blast drops the shake, the flash, the sparks and the ring, and shows a still `bomb.glow` burst glyph (`burstGlyphSize` 64) that fades over `burstGlyphMs` 700, plus the callout.
- Pause freezes every bomb look: the ring, spark, digits, pulse and heat beat all read the fuse's active time.

### Tutorial (spec 0013)

Nova coaches five short drills on the real table. Values live in `tutorial`.

| Piece | Value (`tutorial`) | What you see |
|---|---|---|
| Dim | `tutorial.scrim` (the table background at 70%) | Covers the whole screen except the spotlit control. It never takes a touch: the tutorial decides what passes. Hidden from screen readers, so the table's own labels stay. |
| Cutout | `cutoutRadius` 14, `cutoutPad` 8 | A rounded hole around the control, 8 past its edges, with a `ui.focus` outline that pulses like a playable card (`playablePulse`). It glides to the next control over `base`. When the color picker opens, it moves onto the picker. |
| Coach bubble | `ui.surface`, `ui.surfaceEdge`, `panel` radius | Nova's name, the line, and Next when the step waits for it. It sits at the top or the bottom of the screen, whichever is farther from the spotlit control. A watch step keeps the last line in `ui.inkDim`; a nudge shows under it in `ui.warn`. |
| Skip | secondary text button | Top right, inside the safe area, on a first run only. Asks once: "Skip the tutorial? You can replay it from Home anytime." |

- **Reduce Motion**: the cutout cross fades to the next control instead of gliding, and the outline holds steady instead of pulsing.
- Pause hides the dim, the bubble and Skip; the pause panel offers Resume, Skip tutorial and Leave.

## Names

Every color and action name a player sees or hears comes from the `names` tokens. The engine's internal face names never reach the screen.

| Engine | Shown | Spoken |
|---|---|---|
| color `a`, `b`, `c`, `d` | Magenta, Cyan, Lime, Amber | same |
| `skip` | Block | Block |
| `reverse` | Flip | Flip |
| `draw2` | +2 | plus 2 |
| `wild` | Prism | Prism |
| `wild4` | Prism +4 | Prism plus 4 |
| `bomb` | Bomb | Bomb |
| banner `yourTurn` | Your turn | same (announced) |
| banner `youWin` | YOU WIN | same (announced) |
| callout `block`, `flip` | Block!, Flip! | not spoken |
| callout stack | `+` and the stack total, like +4 | not spoken (the penalty badge reads it) |
| callout color call | the color name and `!`, like Magenta! | not spoken (the ring reads it) |
| callout `blitz`, `missedBlitz` | BLITZ!, Missed BLITZ! | Missed BLITZ! is announced when it is yours |
| callout `reshuffle` | Reshuffle! | not spoken |
| `combo` (2 or 3 cards) | COMBO x2, COMBO x3 | announced politely, with the rival's name |
| `blitzChain` (4 or more) | BLITZ CHAIN x4 | announced politely, with the rival's name |
| `bomb.lit`, `bomb.onYou` | Bomb lit!, Bomb on you! | the spoken lines below the Hot Potato Bomb table |
| `bomb.boom` | BOOM! and `+` the cards drawn, like BOOM! +4 | Boom, you drew 4 (or the rival's line) |
| `bomb.blasts` | Blasts (result panel) | same |

| characters | Frostbyte, Ember, Glitch, Aegis (and Random) | same |
| powers | Freeze, Wildfire, Steal, Shield | same |
| fire banner | the power in caps and `!`, like FREEZE! | the fire line, like "Volt fired Freeze at you" |
| fire reasons | No rival to hit, No cards of this color, Shield already up | shown on tap |
| aim words | Fire Freeze, Target with Freeze, Burn, Unburn, Shield up, Back | same; Power cancelled is announced on Back |
| result line | Powers fired | same |
| clock callouts | Time's up!, Kept | one polite line per timeout, like "Time's up, you drew 1" or "Volt ran out of time" |
| clock warning | the 3, 2, 1 digits | "3 seconds", once per deadline on your turn |
| result line | Timeouts | same |

The last card call is always "BLITZ!". A test renders the whole Design Gallery and fails if any text or label says Skip, Reverse, Wild or Draw Two.

## Do's and Don'ts

### Do:
- **Do** take every color, size, radius, duration and spring from `@/ui/theme`.
- **Do** give every color meaning a second cue: a shape, an outline, a lift, an opacity or words.
- **Do** keep the table dark and empty enough that the cards are the brightest things on screen.
- **Do** use `GameText` for all text, and `fixed` for card glyphs and HUD counts.
- **Do** give every control a `testID`, a role and at least a 44 × 44 hit area.
- **Do** change `tokens.ts` and this file in the same commit.

### Don't:
- **Don't** use iOS HIG or Material styling (system buttons, sheets, switches) in game UI.
- **Don't** put live blur, frosted glass or drop shadows on cards.
- **Don't** turn off or dim card glow to save frames; trim the effects tier instead.
- **Don't** use a red, yellow, green and blue color set, or any copied card game name, art or logo.
- **Don't** write a hex or named color outside `src/ui/theme/`.
- **Don't** animate with raw Reanimated configs or drive frames from React state.

## Originality Checklist

Run this before any new card art, logo, card back or color change. All six must pass.

1. No red, yellow, green and blue four color set, and no card color within 20° of hue of those primaries at the same time.
2. No white oval or tilted ellipse in the card center, and no black border with a white inner field.
3. No user visible use of "Skip", "Reverse", "Wild" or "Draw Two" (the banned names test).
4. The logo and card back use only the BLITZ! wordmark, with no lettering style, lightning badge or color quad borrowed from an existing card game.
5. Action icons are drawn for this game: Block, Flip, Prism and Bomb each have a glyph not copied from an existing card game.
6. An Impeccable `critique` names no resemblance to an existing product as a finding, or each one is fixed.

## Licenses

Credit these in the store listing and the app's credits (feature #19).

| Asset | License |
|---|---|
| Chakra Petch (Cadson Demak), via `@expo-google-fonts/chakra-petch` | SIL Open Font License 1.1 |
| Inter (Rasmus Andersson), via `@expo-google-fonts/inter` | SIL Open Font License 1.1 |
| Phosphor Icons, via `phosphor-react-native` | MIT |
| `react-native-svg` | MIT |
