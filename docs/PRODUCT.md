# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

## Users

Players aged 13 and up who already know color and number shedding card games. Casual players come first: they pick it up in seconds and play quick 3 to 5 minute matches on the go (a commute, a queue, the couch). The same game rewards competitive players with depth: chaining combos, winning Slam-In races, using Blitz Powers well, and replaying to improve.

## Product Purpose

Blitz Deck is an original, fast card game for iOS and Android. You match cards by color or number, chain combos, slam in out of turn, beat the shot clock and dodge the bomb to empty your hand first. v1 is solo play against AI bots with personalities; online play comes later. Success means a match that feels quick and exciting from the first minute, and a player who wants one more round.

It is the flagship title of a new AI gaming agency, so the quality bar is very high, and its design system is meant to carry over to the agency's later titles.

## Positioning

A classic color and number shedding game turned real time: combo chains, out of turn Slam-Ins, a shot clock and a hot potato bomb, against bots with personalities, in an original neon arcade look.

## Operating Context

- Phone play in portrait, often in short bursts on the go.
- Matches run against bots on the device, with no network needed. Online multiplayer is a later release.
- Speed matters during play: the shot clock gives about 6 seconds per turn, and Slam-In rewards the fastest exact match tap, so the table must read at a glance.

## Capabilities and Constraints

- Built with Expo and React Native for iOS and Android (spec 0001). Cards are native views and Skia draws the table, glow and particles.
- A pure, deterministic rules engine owns every rule (spec 0002). The UI only sends moves and reads state.
- Twists: Combo Chains and the Blitz Meter (unlocks Blitz Powers), Slam-In, Shot Clock, Hot Potato Bomb.
- Money: free with ads, plus a one time "remove ads" purchase.
- Card names are original: Block, Flip, +2, Prism, Prism +4, Bomb. The last card call is "BLITZ!".
- The reference device is an iPhone 11. Motion must hold 60 fps there, and effects step down on slower phones.
- No fixed deadline: quality over speed.
- Open: the exact age rating and the ad network setup are settled by features #18 (ads) and #19 (store listing), within the 13+ general audience decided here.

## Brand Commitments

- Custom neon game UI, never iOS HIG or Material styling. The game keeps one look on both platforms; only system behaviors (safe areas, accessibility, haptics) follow each OS.
- Original branding only: the name Blitz Deck, its own colors, art, card names and the "BLITZ!" call. Never use another card game's name, art, card names or look. The words Skip, Reverse, Wild and Draw Two never appear in the product.
- The visual world is recorded in `docs/DESIGN.md` and in code in `src/ui/theme/tokens.ts` (spec 0003).

## Evidence on Hand

None yet: no players, reviews, testimonials, metrics or press. Future work must not invent any.

## Product Principles

1. Fast to read, fast to play: anyone can follow the table at a glance under the shot clock.
2. Easy to learn, deep to master: casual players are never blocked, and competitive players always have more to chase.
3. Original in every detail: names, art and look are our own.
4. Smooth on the phones people own: 60 fps on an iPhone 11, gracefully lighter below that.

Open (not yet decided): when ads may appear, and whether anything beyond "remove ads" is ever sold. Feature #18 settles these.

## Accessibility & Inclusion

- Color is never the only signal: each card color has its own corner shape, and card states differ by outline, lift and opacity, not only hue.
- Text and key surfaces meet at least 4.5:1 contrast. Gameplay text respects the OS font size up to 1.3 times.
- Every control has a VoiceOver and TalkBack label and role, and every card speaks its face (for example "Magenta 1").
- Reduce Motion turns off particles, pulses and shimmer and shortens transitions.
- Tap targets are at least 44 points.
