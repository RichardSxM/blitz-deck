# 0006. Home and match setup: rationale

The decision record behind [index.md](index.md). Builds do not need this file.

## Context

Feature #7 in the scope promises "launch to a dealt match in two taps or fewer". Today the home screen (`src/app/index.tsx`) is a scaffold placeholder: a wordmark, a Play button that always opens a 4 seat Normal table, and, in dev builds only, three "Play Easy / Normal / Hard" buttons added for the spec 0005 playtest. There is no way for a player to choose the table size or the difficulty, even though the `/match` route already accepts both (`/match?seats=2|3|4&difficulty=easy|normal|hard`, specs 0004 and 0005).

The forces are mostly about speed and first impressions. Blitz Deck is the agency's flagship, so the home screen is the first thing a store reviewer and a new player see, and it has to read as a neon arcade card game at a glance (DESIGN.md, "The Neon Sign Arcade"). At the same time a returning player wants to get back into a match with as little friction as possible, so setup cannot be a gate in front of every match.

There are hard constraints too. The dev machine cannot build SDK 58 locally, so any new native module means a cloud EAS dev build before anything can be tested. No storage library is installed yet (MMKV is planned in spec 0001 but "added just in time"). The import rules say `ui/` never imports `bots/` and never calls the engine's `apply`, and routes in `src/app/` stay thin. Settings (#15), Profile (#16) and Characters (#9) will later want space on this screen, but they do not exist yet.

This spec assumes nothing outside existing specs: the match table (0004), the bot difficulty contract (0005) and the design system (0003) are all in place.

## Options considered

### Option 1: Setup inline on home, Play deals at once

The chips sit on the home screen above Play; Play deals with whatever is lit.

**Pros**:
- One tap to a match from launch; the whole setup is visible at a glance.
- No extra screen, sheet or route.

**Cons**:
- The home screen carries a small form, which takes space the hero could use.
- As Characters (#9) and Settings (#15) arrive, the layout has to make room.

### Option 2: Play opens a setup sheet with a Deal button

Home shows only the hero and Play; Play opens a bottom sheet holding the choices and a Deal button.

**Pros**:
- The cleanest, most poster like home screen.
- A natural place to grow the setup later (character pick, house rules).

**Cons**:
- Every match costs two taps, so the scope's bar is met with nothing to spare.
- A sheet adds a modal route and its own motion and dismissal rules.

### Option 3: Quick Play plus Custom

Two buttons: Quick Play deals with the last setup, Custom opens a setup sheet.

**Pros**:
- One tap for regulars, full control for the curious.

**Cons**:
- Two primary actions compete on the first screen a new player sees.
- With session only memory, Quick Play's "last setup" is invisible, so you don't know what you're about to get.

## Rationale

The scope's done bar is about taps, and only Option 1 beats it rather than just meeting it: a new player taps once and is playing, which is also the best tutorial until #14 exists. Option 2's cleaner screen is real, but it charges every returning player a second tap forever to win a poster shot, and a sheet brings a modal route and motion rules this skateboard slice does not need. Option 3 solves the regular's problem but puts two primary actions in front of a first time player and, with no persistence, hides what Quick Play will deal.

Session only memory follows from the machine constraint: a native storage module now would block testing on a cloud dev build for a convenience that Settings (#15) will need to build properly anyway. Within a session the store already gives "Home, Play" the same table, which covers the common loop.

The inline form costs hero space, so the hero stays static (baked glow cards, no Skia canvas) and the screen holds nothing else. When Characters (#9) and Settings (#15) land, they will need their own placement decisions; this spec does not reserve space with placeholder buttons, because a dead end on the first screen reads unfinished.
