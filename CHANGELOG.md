# Changelog

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Game rules engine for classic Blitz Deck matches in `src/engine` (`ENGINE_VERSION` 1, see spec 0002). It is pure TypeScript with no React, Expo, timers or `Math.random`, so the same seed and the same moves always replay the same match.
- `createMatch` builds the deck, deals 2 to 4 seats, flips a number start card and picks the first seat from a seeded RNG (sfc32).
- `apply(state, move)` runs the classic rules: matching, Skip, Reverse, Draw 2 and Wild +4 stacking, drawing with the play or keep choice on a playable drawn card, BLITZ! calls with a 2 second window and a draw 2 penalty, going out, ranking, and a stall guard (turn cap and 30 minute match cap).
- Time enters only through `settle` and `tick` moves, and `nextDeadline` tells the runner when to send the next `tick`. Every timed rule shares this one deadline path.
- An illegal move returns `{ ok: false, error, state }` with one of 27 typed error codes and leaves the state untouched. The engine never throws for a player mistake.
- `view` gives each seat a hidden information view, and `legalPlays` gives play hints that always agree with the rules, for the UI and the bots.
- `simulate` plays whole matches with an instant runner, for tests and bot work.
- Twist slots (chains, slams, shot clock, bomb, powers) are in the state shape but switched off. `createMatch` refuses a ruleset that turns one on until its feature ships.
