# 0003. Rationale: neon sign design system

Decision record for [index.md](index.md). `/develop` does not read this file.

## Context

> ⚠️ Premise note: the scope's "done when" asks for components that "render on device at 60fps". Your only test hardware right now is an iPhone 11 running Expo Go (no paid Apple account, no Android phone, a 2015 Mac that can't build SDK 58). Expo Go in perf mode is close to a release build but is not one, and the reference mid range Android stays unmeasured. So this feature can only be done provisionally on device: the Android check is recorded as owed, not skipped. The alternative was to block the feature on new hardware or a paid account, which you declined.

Blitz Deck has a working pure engine (spec 0002) and a proven hybrid render path (spec 0001: cards as Reanimated views, one Skia canvas for table, glow and particles), but no visual language. The engine only knows abstract color keys `a` to `d` and codes like `skip` and `wild4`. Spec 0002 left the color names and the action art to this spec, and required them to be clearly original. Every Release 1 screen (#5 Match table, #7 Home) is blocked until there are tokens and base components to build with.

The forces at play:
- **Performance on mid range hardware.** Neon means glow, and glow means blur. With up to ~30 cards moving at once, a blur per card per frame is the most likely thing to break 60fps on the reference Android.
- **Readability at speed.** Shot Clock and Slam-In make play fast. A card must read in a glance at 44 × 62 design units (opponents' hands), and four similar hues fail about 1 in 12 men without a second signal.
- **Originality.** This is the agency's flagship and must not echo the well known color matching card game, its palette, names or card layout.
- **Two render layers, one look.** RN views and Skia paints must read the same values, or the glow drifts from the card it belongs to.
- **Budget and tooling.** Free tools only. You want the best design tooling researched, and later agents must be able to follow the system without re-deriving it.
- **Future cosmetics.** #16 will sell or unlock table themes and card backs, so those surfaces need to be swappable without refactoring.

## Options considered

### Option 1: Typed token module + RN components + baked glow images, Impeccable and on device gallery workflow (chosen)

A typed `tokens.ts` read by RN styles and Skia paints; custom components; glow baked into three white sprites at startup and shown tinted inside each card view; `DESIGN.md` written through Impeccable and kept in step by a test; a dev gallery on the phone as the visual source of truth.

**Pros**:
- One typed source for both render layers, and the glow cost stays flat as card count grows.
- Fully original components, free tooling, and design context that agents can read (PRODUCT.md, DESIGN.md).

**Cons**:
- Every component is built by hand, and baked glow is less flexible than live blur.
- Two token descriptions (TS and DESIGN.md) need a drift test.

### Option 2: Figma led system with the Figma MCP

Design the system and screens in Figma, pull tokens and frames through the Figma Dev Mode MCP, and generate code from frames.

**Pros**:
- Visual design happens on a canvas built for it, and frames are easy to share with future human designers.

**Cons**:
- The desktop MCP needs a paid Dev or Full seat, and the free remote quota is very small. That breaks the free only budget.
- Figma can't preview Skia glow or Reanimated motion, so the real look still has to be judged on device.

### Option 3: Off the shelf RN UI kit (Tamagui, gluestack or similar) themed neon

Adopt a component library with a theme system, restyle it neon, and build only the card yourself.

**Pros**:
- Buttons, panels and text arrive ready, with a theming system built in.

**Cons**:
- These kits target app UI, not game UI. Glow, Skia integration and per frame motion still need custom work, and a heavy dependency fights the "custom look" goal.
- More upgrade surface on an SDK that changes every release.

### Option 4: Draw everything in Skia (cards included)

Render cards, controls and text inside the Skia canvas for full visual control and real live glow.

**Pros**:
- Maximum visual freedom, and the glow can be animated without limits.

**Cons**:
- Spec 0001 already rejected Skia cards: no native accessibility, no Maestro `testID`s and no native hit testing.

## Rationale

Option 1 is the only one that meets the performance force and the budget force together. Baking glow once on the CPU is the path the render spike already proved, and showing it as a static tinted image per card costs nothing per frame, so it carries little new risk. Live blur (the glass card, or per card `BlurMask`) is exactly the cost that threatens the reference Android. That's also why the neon sign face won over glass after you compared both in the preview: it gets its color from an outline, not a fill, and stays crisp in a crowded fanned hand. (basis: spec 0001, Skia Atlas particles and the render spike; GPU cost of per frame blur passes)

The typed module as the source of truth, with `DESIGN.md` mirrored, keeps edits type checked where they are used, and still gives Impeccable the tokens it reads for drift checks and design commands. Codegen from DESIGN.md (the runner up) would put edits in an untyped file and add a build step for a small, slow changing token set. (basis: Impeccable context docs, tokens in DESIGN.md frontmatter; your AGENTS.md, strict TypeScript)

Impeccable as a skill only with telemetry off takes the part that works for React Native (`init`, `document`, `shape`, `typeset`, `colorize`, `layout`, `animate`, `critique`, `audit`, `polish` and the rest) and skips what doesn't: the detector, live mode and edit hook are web only, and the hook would run on every edit for no benefit. Platform `adaptive` with a "custom game UI" commitment stops it pushing iOS or Material patterns onto a game. Figma was rejected on budget alone; Stitch could be useful for exploring screens later, but its React Native output is unconfirmed. (basis: Impeccable README and docs; Figma MCP plans page)

Readability and originality decided the palette and names: magenta, cyan, lime and amber are native neon hues that sit far apart in hue and avoid the classic four primaries. A shape per color covers colorblind players now, cheaply, instead of redoing card art in the Accessibility pack. Block, Flip, Prism and Bomb replace borrowed card vocabulary while saying what each card does. Plain color names keep labels and screen readers clear. Chakra Petch gives an arcade voice without the overused Orbitron look, and Inter keeps small UI text and counts legible with tabular numbers. (basis: WCAG 2.2 use of color and contrast minimum; spec 0002 follow-up on original names)

### Glow placement (changed after the cross check)

The first draft drew every card's glow in one shared Skia Atlas behind all the card views, positions fed from shared values each frame. A cross check by a second model showed two problems: in a fanned hand the canvas sits under every card, so the top card's halo is hidden by its neighbors exactly where glow matters, and it needs per frame slot and buffer plumbing between cards and the canvas. Baking three white sprites once (still the CPU path the spike proved) and showing one inside each card view as a tinted image fixes the layering, removes the plumbing and keeps the cost per frame at zero. What it gives up: the glow can only change opacity, not shape, and it can't be a gradient. You chose the per card image. (basis: render spike's `makeNonTextureImage` path; z order of RN views over one shared canvas)

The same cross check settled about 19 smaller gaps (the gallery gate in perf mode, the lint rule, Reduce Motion snapping by default in Reanimated, state numbers, accessibility contract, frontmatter keys, jank counting, human steps), all applied in `index.md`.

### Playable state (changed after the Impeccable critique, 2026-12-02)

The critique on your iPhone screenshots (finding F5) showed `rest` and `playable` were almost the same in a still frame: one extra unit of outline and a little more glow. With Reduce Motion on, the pulse stops and the difference nearly disappears, so a player can't spot their legal cards at a glance. `playable` now sits raised 6 design units, with outline 3 and glow 0.9. A raise is a change of position, so it works without color and without motion, and it reads as "pick me" in a fanned hand. It stays well short of `selected` (raised 14 and scaled 1.06), so the two never blur together. The runner up was a second inner outline (a double tube): also shape based, but it adds a layer to every card and makes the neon busier, and a thin inner line is hard to see on 44 wide cards. (basis: WCAG 2.2 use of color, 1.4.1; Impeccable critique F5)

## Tooling landscape scan (2026-12-02)

Full notes: `docs/.agent-cache/research/design-system-tooling.md`.

- **Impeccable** (`pbakaus/impeccable`, Apache 2.0, free): 24 commands. Setup: `init` (PRODUCT.md), `document` (DESIGN.md with frontmatter tokens), `extract`, `shape`, `doctor`. Create: design, `generate`, `typeset`, `colorize`, `quieter`, `bolder`, `layout`, `distill`, `adapt`, `animate`, `overdrive`. Review: `critique` (scored), `audit` (P0 to P3), `polish`, `harden`, `clarify`, `optimize`, `onboard`, `delight`. Also `pin`, `ignores`, `telemetry`, `update`. Native support is alpha. `audit` and `adapt` read React Native source, while the detector (62 rules), live mode and hooks are web only. Telemetry is on by default and can be turned off. The full installer adds hooks that run even when you deny commands, and downloads an engine binary.
- **Anthropic frontend-design**, **ui-ux-pro-max**: already available at user level, used for direction.
- **Registry hits**: `expo/skills@expo-animation` (official), `gamedev-skills/awesome-gamedev-agent-skills@game-ui-ux`, `ceorkm/mobile-app-ui-design@mobile-app-ui-design`, `pproenca/dot-skills@expo-design-system` (low adoption, not chosen), `jakubkrehel/skills@better-typography` (web focused, not chosen). Install counts are self reported, and none was reviewed for quality before this spec, hence the read before install step.
- **Figma Dev Mode MCP**: the remote server has a small free quota (sources disagree on the number). The desktop server needs a paid seat.
- **Google Stitch**: free AI mockups with MCP export. Pricing and React Native output unverified.
- **Fonts** (OFL, on npm as `@expo-google-fonts/*`): Orbitron, Audiowide, Chakra Petch, Michroma, Russo One, Bungee (display). Inter, JetBrains Mono, IBM Plex Mono (UI and numbers).
- **Icons**: Phosphor (MIT, six weights), Lucide (ISC), Tabler (MIT).

## References

**Project sources**:
- `AGENTS.md`: engine purity, import direction, UI thread motion, testID and role on every control.
- Spec 0001 (stack): hybrid views + Skia, 390 × 844 design space, Atlas particles, the render spike and its jank rule, follow-up "tokens usable from RN and Skia, fonts loaded for both".
- Spec 0002 (engine): `Color` keys, faces, `meterMax` 5, follow-up "neon names and art, clearly original".
- Installed skills: `react-native-skia`, `reanimated-skia-performance`, `expo-router`.
- Scope row #4 and the memory of your free only budget and test hardware.

**Practices & standards**:
- WCAG 2.2: use of color (1.4.1), contrast minimum (1.4.3), target size.
- Design tokens as a single source of truth, mirrored to documentation with a drift check.
- Precomputing expensive effects (sprite baking) instead of per frame blur.

**Links** (web verified during this design session):
- Impeccable repository: https://github.com/pbakaus/impeccable
- Impeccable docs: https://impeccable.style/docs
- Impeccable context files and platform setting: https://impeccable.style/docs/context
- Impeccable design system docs: https://impeccable.style/docs/design-system
- Impeccable getting started: https://impeccable.style/tutorials/getting-started
- Figma MCP plans and access: https://developers.figma.com/docs/figma-mcp-server/plans-access-and-permissions
