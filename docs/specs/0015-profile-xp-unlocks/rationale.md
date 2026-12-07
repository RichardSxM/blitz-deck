# 0015. Profile, XP and unlocks: rationale

The decision record behind [index.md](index.md). `/develop` builds from `index.md` and skips this file.

## Context

Blitz Deck has a full match loop (Releases 1 to 3), but nothing carries over from one match to the next. Scope row #16 asks for XP, levels and unlocks (characters, card backs, table themes) saved on the device. Its done when: progress survives restarts, unlocks show clearly on level up, and the first hour stays rewarding. On 2026-12-06 you raised the bar for the whole game to "game of the year" level and asked for fully illustrated unlock art, not palette swaps.

Forces that shaped the design:
- **Local, single player, plain JSON.** There are no accounts until online play (deferred). Persisted stores go through `kvStorage` (MMKV, memory in Expo Go), sanitize field by field, and never throw (AGENTS.md, spec 0014).
- **Replays must stay exact.** Matches replay from `(seed, setup, moves)`. Anything that changes who gets which character has to be captured in `setup` (spec 0008).
- **The theme seam already exists.** Spec 0003 AC-12 routes every table and card back color through `useTheme()`, and named #16 as the feature that fills it.
- **60fps on an iPhone 11 is the bar** (spec 0003). Art cannot cost per frame, and cards are Reanimated views, not Skia.
- **Free only budget and an old Mac.** No paid art tools or services. EAS dev builds are rationed, so the feature must not need new native code.
- **Content on hand:** four characters with powers; new characters would need engine work. Your matches run roughly 3 to 4 minutes (an estimate; AC-17 measures it).

## Options considered

### Where XP is earned and saved

**Option 1: one profile record, pure progression module, award in the runner (chosen).** A single `profile.v1` record holds total XP, owned items, equipped items, fresh badges and lifetime stats. A pure module computes the curve and the XP lines, and the runner awards once per finished session.
- Pros: one atomic write per match; the curve can be retuned freely (only total XP is saved); pure functions are trivial to property test; the award is tied to the session, not to rendering.
- Cons: lifetime stats are running totals, so a stat added later starts at 0 for existing players.

**Option 2: a match history log, with everything derived.** Save one small entry per finished match; XP, level and stats are computed from the log.
- Pros: any future stat can be backfilled; a full audit trail.
- Cons: the record grows without bound, so it needs compaction; hydrate cost grows with play time; it rebuilds what MMKV and a running total already give, for a game with no server to reconcile against.

**Option 3: award on the result panel's mount.** The UI computes and saves XP when the panel opens.
- Pros: the fewest touch points; no runner change.
- Cons: saving tied to rendering (a double mount or a remount double awards, and a skipped panel never awards); drills hide the panel, so the rules get split across screens.

### How illustrated art reaches the screen

**Option A: SVG source baked to PNG by a script (chosen, your pick).** Hand authored SVG in `assets/art/src/`, rendered by `@resvg/resvg-js` to PNG at three densities, committed.
- Pros: zero per frame cost; an editable, diffable source; deterministic, like the synth scripts; images fit the card views (`expo-image`) and the table canvas (Skia `useImage`).
- Cons: bigger bundle; resvg has no system fonts, so the script must load Chakra Petch explicitly; a tweak means running the bake again.

**Option B: draw live in Skia from paths.** No image files.
- Pros: sharp at any size; no bundle growth.
- Cons: up to 30 or more backs on screen would each need a canvas or a shared picture inside Reanimated views, which works against spec 0001's choice of views for cards (accessibility and Maestro).

**Option C: hand made PNGs from a design tool.**
- Pros: suits a commissioned artist later.
- Cons: no source in the repo; every change is a manual export.

## Rationale

**Option 1** fits the forces directly. A single total keeps the record tiny and the curve free to retune, which matters because AC-17's simulation exists to tune it. The runner is the only place that sees the exact end of a non drill session, so awarding there makes "once per match" a structural rule instead of a UI convention. Option 2 is the right shape with a server and accounts; it can be revisited with online play.

**Saving owned items, not deriving them from level**, keeps promises: retuning the track never takes back what a player has. It also gives the deferred shop a place to put purchases.

**Option A** follows the pattern the project already trusts: generated assets from code (`synth-sfx.py`, `synth-music.py`) and baked images (the glow sprites). The table image is drawn once in the retained Skia canvas, and a card back is one cached bitmap reused by every card. That respects the 60fps bar without moving cards into Skia.

**The numbers** come from one anchor: the smallest possible award (40 XP, last place Easy Classic) is exactly level 2. So any finished match unlocks Glitch even if the tutorial was skipped, and the tutorial reward is the same 40. The first draft grew the step to each next level by 40 (100, 140, 180, ...), aiming to keep levels 2 to 9 one or two matches apart in the first hour. During the AC-17 proof work on 2026-12-07 you retuned it to a first step of 200 growing by 120 (`40 + 200(n − 2) + 60(n − 2)(n − 3)`: 40, 240, 560, 1000, 1560, 2240, 3040, 3960). Only total XP is saved, so the retune needed no migration. The target stays level 7 to 9 after an hour, the same window AC-17 asserts. An exponential curve was rejected because it front loads the fun and then stalls. AC-17 checks the result against simulated play rather than trusting this estimate.

**Characters at 2 and 5**, first in the track (your pick): the biggest unlock lands right after the tutorial, when a player decides whether to stay. Bots keep the full roster, so locked characters show up as rivals first, which shows what's coming.

## Art direction evidence

The art direction was locked on 2026-12-06 after two passes. Both were reviewed by you as a published concept sheet, and the second was rendered and checked headless before publishing. The sheet is saved beside this spec as [art-concepts.html](art-concepts.html); the generator code in it is the starting point for the SVG sources.

| Item | Level | Direction |
|---|---|---|
| Circuit (back) | 3 | Raised chip with pins and a lime bolt; cyan tube traces mirrored to the frame over faint board wiring; lime data pulses. |
| Afterglow (back) | 6 | Sliced amber to magenta sun in a magenta haze behind two ridges; its reflection breaking up on a neon floor grid; sparkling stars. |
| Arcade Token (back) | 8 | A thick reeded lime coin with a rim highlight, a ring of text and a raised amber bolt; one color shape in each corner. |
| Rooftop (table) | 4 | Two skyline layers at dusk behind the rivals, a crescent moon between the fans, blinking antennas, a BLITZ! roof sign, a magenta horizon, a dotted rooftop running toward you. |
| Deep Tide (table) | 7 | Light rays through teal water, kelp at both edges, a magenta and a cyan jellyfish beside the rivals, bubbles, slow wave lines top and bottom. |
| Copper Lounge (table) | 9 | A slatted back wall, two pendant lamps between the rival fans casting warm cones, a copper rail, a hex floor glowing under the hand. |

Rules from the passes, which carry into the build:
- Every tube is three strokes: a soft halo, the colored tube, and a white hot core.
- Art lives at the edges. The middle of a table stays calm where the piles sit, and nothing overlaps the rival fans (the first pass's moon and lamps were moved off them).
- Each back keeps one bold center so it reads at 44 by 62.
- Only the four card colors plus existing UI tokens; any new value joins `tokens.ts` and `DESIGN.md`.

## Tool discovery

On 2026-12-06 the registry and web search for the new tool (resvg) found no official skill or MCP server; the candidates are in `docs/.agent-cache/tool-discovery/profile-xp-unlocks.md`.
- **Installed:** `resvg` from `yankeeinlondon/rusty-biscuit` (documentation only, Rust focused).
- **Declined by you:**
  - `zhuconv/viberesearch` `svg-to-png-render`: it renders with Chromium through Playwright, not resvg.
  - The ClaudSkills resvg SKILL.md: it has no installable repo.
  - All resvg MCP servers: a headless Chrome render already covers looking at the art.
