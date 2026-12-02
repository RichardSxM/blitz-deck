# Verify: Design system & neon UI foundation · spec 0003 · updated 2026-12-02
_Steps derived from spec 0003 acceptance criteria and its Value sourcing table. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual (iPhone 11, `pnpm start:go:perf`, open in Expo Go)
- [ ] Launch the app → the splash holds briefly, then Home shows "BLITZ DECK" in Chakra Petch with a neon glow, no system font flash → AC-11
- [ ] Home → tap "Open design gallery" (`open-design-gallery`) → the gallery opens on the indigo grid table with the jank meter at the top → AC-13
- [ ] Gallery → Every face: 4 rows of 1 to 9 plus Block, Flip, +2 in Magenta, Cyan, Lime, Amber, then Prism, Prism +4, Bomb and a back. Each colored card shows its shape in both corners (diamond, circle, triangle, square) → AC-3
- [ ] Every card has a soft glow behind it that matches its outline color, with no hard edge or box around the glow → AC-5
- [ ] Sizes panel: `sm` cards have no corners and a shape under the glyph; `md` and `lg` have corners, the bottom one rotated 180° → AC-3
- [ ] States panel: rest, playable (raised a little, thicker outline, slow pulse; still clearly raised with Reduce Motion on), selected (lifted and bigger), disabled (thin outline, dimmed body, faint glow) are each clear without relying on color → AC-4
- [ ] Prism with a chosen color: the outline, glow and corner shape take the chosen color → AC-3
- [ ] Controls: press and hold each button → it shrinks a little, the outline thickens, the glow flares and the tube fills. Disabled is dimmed and does nothing. The BLITZ! button pulses → AC-6
- [ ] Meter: tap + and − → cells light one by one, the glow rises with fill, and it pulses when full (5 of 5) → AC-7
- [ ] Players: the active chip has a thicker cyan outline, a glow and a ▶ marker; the long name ends in "…" while the count stays readable → AC-7
- [ ] VoiceOver on: a card reads "Magenta 1"; the Prism +4 with Amber chosen reads "Prism plus 4, Amber chosen"; the meter reads "Blitz meter, 3 of 5"; the active chip reads "Nova, 4 cards, their turn"; the icon button reads "Pause" → AC-8
- [ ] iOS Settings → Accessibility → Larger Text at max → reopen the gallery → text grows only up to 1.3×, card numerals and the meter count stay fixed, button labels stay on one line → AC-8
- [ ] Type panel: the Skia sample line draws "BLITZ! 0123456789" in Chakra Petch (not the fallback message) → AC-11
- [ ] Tap "Try alt theme" → the table, grid, vignette and every card back switch to the green alt theme with no reload; tap again to switch back → AC-12
- [ ] Run stress scene → leave it running 30 s untouched → the meter shows "total" under 1% over at least 30 s and a "pass" badge. Record the numbers below → AC-13
- [ ] iOS Settings → Accessibility → Motion → Reduce Motion on → relaunch the app → the gallery has no particles, no grid shimmer and no playable pulse, yet cards still lift with a short fade instead of a snap → AC-9
- [ ] Every word on screen uses Block, Flip, +2, Prism, Bomb; never Skip, Reverse, Wild or Draw Two → AC-15
- [ ] Production variant (`APP_VARIANT=production pnpm start:go`) → open `/dev/design-gallery` by deep link → it redirects home → AC-13

## Value sourcing (one step per source)
- [ ] Card face from `cardOf(cardId)`: card ids 0, 72, 96, 100, 104 in the gallery read Magenta 1, Magenta Block, Prism, Prism plus 4, Bomb → face source
- [ ] Hue, shape, glyph from tokens: change `color.card.a.base` in `tokens.ts` → every Magenta card, swatch and shape follows (revert after) → token source
- [ ] Spoken name from `names`: change `names.face.skip.label` → the Block corner label and spoken label change everywhere (revert after) → names source
- [ ] Prism chosen color from the `chosenColor` prop: the four Prisms in the States panel each show the color passed to them → chosenColor source
- [ ] Card state from the caller: the States panel passes each state explicitly and each renders its tokens → state source
- [ ] Lift, outline, glow, opacity from `cardState`: change `cardState.selected.lift` to 30 → the selected card lifts higher (revert after) → cardState source
- [ ] Card position from the caller's animated style: stress cards move while their faces and glow move with them → style source
- [ ] Glow sprite from `useGlowSprite(size)`: `sm`, `md`, `lg` glows fit their card sizes with no clipping → sprite source
- [ ] Meter value and max from props: the gallery meter steps 0 to 5 with its buttons and never goes past either end → meter source
- [ ] Player chip from props: the three chips show the names and counts passed (1 card is singular) → chip source
- [ ] Motion from `useMotion()`: with Reduce Motion on at launch, the selected card lift takes about 160 ms with no bounce → motion source
- [ ] Effects from `useEffects()`: on the high tier the stress scene shows 300 particles; after a tier drop it shows fewer → effects source
- [ ] Tier from `JankMonitor`: throttle the phone (Low Power Mode plus the stress scene) until the badge reads "tier low"; it stays low until the app restarts → tier source
- [ ] Text size from the OS font scale capped by `type.maxScale` → covered by the Larger Text step above → text size source
- [ ] Table and card back colors from `useTheme()` → covered by the theme swap step above → theme source
- [ ] Fonts from `@expo-google-fonts/*`: in airplane mode on a fresh install, fonts still load (they are bundled) → font source
- [ ] Gallery access from `appVariant` → covered by the production redirect step above → access source

## Commands
- [ ] `pnpm check` → lint (zero warnings), Prettier and typecheck pass → AC-1
- [ ] `pnpm test` → all suites pass, including contrast (AC-8), 106 card labels and shapes (AC-3, AC-8, AC-15), states (AC-4), glow fallback (AC-5) and tier (AC-10)
- [ ] Put `'#fff'` in `src/ui/Button.tsx`, run `pnpm lint` → it fails with the spec 0003 color message; revert → AC-1
- [ ] `maestro test e2e/design-gallery.yaml` on a dev build (or `-e APP_ID=host.exp.Exponent` in Expo Go) → passes → AC-3, AC-6, AC-8, AC-13

## Owed before this feature can close
- [x] You read, then install `impeccable`, `expo-animation`, `game-ui-ux`, `mobile-app-ui-design`; then `/impeccable init` writes `docs/PRODUCT.md` → AC-2 (done 2026-12-02: each skill read before install and diffed after; `docs/PRODUCT.md` holds platform `adaptive` and the custom neon game UI commitment)
- [ ] Build plan task 7: `/impeccable document` writes `docs/DESIGN.md` with the pinned frontmatter, plus the drift test → AC-2 (the banned names gallery test is already in `src/ui/gallery/__tests__/bannedNames.test.tsx`)
- [ ] Gallery screenshots on the iPhone, Impeccable `critique` and `audit`, P0 and P1 fixed or waived, your sign off → AC-14

## Stress proof record (AC-13)
| Date | Device | Mode | Seconds | Total janky % | Tier | Result |
|---|---|---|---|---|---|---|
| 2026-12-02 | iPhone 11 | `pnpm start:go:perf` | 30 | 0 to 0.5 | high | pass |

## Acceptance-criteria coverage
- AC-1: Commands (check, lint probe) · AC-2: Owed (PRODUCT.md, DESIGN.md, drift test) · AC-3: Every face, Sizes, Prism chosen, Maestro · AC-4: States · AC-5: glow look, glow fallback test · AC-6: Controls, Maestro · AC-7: Meter, Players · AC-8: VoiceOver, Larger Text, contrast test · AC-9: Reduce Motion · AC-10: tier test, tier source · AC-11: launch, Skia sample · AC-12: theme swap · AC-13: gallery, stress proof, production redirect · AC-14: Owed (critique, sign off) · AC-15: banned names check, card label tests, gallery banned names test
