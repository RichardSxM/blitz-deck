# 0008. Characters and Blitz Powers

**Date**: 2026-12-03
**Status**: In Progress

## Summary

This spec gives the Blitz Meter its payoff. Four original characters (Frostbyte, Ember, Glitch, Aegis) each carry one Blitz Power (Freeze, Wildfire, Steal, Shield), and when your meter is full you tap it, aim, and fire as a free action before you play. You pick a character from a small tile on Home (Random by default), bots take their favorite from what is left and fire through their scored policy, and an arena test keeps every character winning between 20% and 30% so no power wins a match on its own. Classic stays untouched.

## Requirements

**User stories**:
- As a player, I want to pick a character before a match, so that my Blitz games have a signature move I chose.
- As a player, I want to fire my power when my meter is full and aim it where it hurts, so that long chains pay off with a big moment.
- As a player, I want to see every rival's character and status (frozen, shielded) and read what their power does, so that I can plan around it.
- As a player, I want bots to pick and fire powers in their own style, so that rivals stay distinct.
- As a screen reader user, I want to fire and aim powers without gestures, so that powers are not a sighted only advantage.

**Acceptance criteria**:

*Engine*
- **AC-1**: Roster and registry. `CharacterId` is `'frostbyte' | 'ember' | 'glitch' | 'aegis'` and `CHARACTER_IDS` lists them in that order. `CHARACTERS` maps each to its `powerId` (`freeze`, `wildfire`, `steal`, `shield`). A power registry in `src/engine/rules/powers/` holds, per power, `canFire(state, seat)`, `targets(state, seat)` and `fire(ctx, seat, args)`. `SeatState.characterId` and the view's `characterId` narrow to `CharacterId | null`. `createMatch` throws (setup error) on an unknown id or on the same non null id at two seats. `test.surge` is removed and its tests move to the real powers. `ENGINE_VERSION` goes up by one, and the golden Classic replay from spec 0007 AC-1 replays identically.
- **AC-2**: Firing. Spec 0002 AC-20 holds, refined here. `firePower` is accepted only from the current seat in stage `choose` (also while a penalty stack is aimed at it), with a full meter and a `characterId`. Checks run in this order, first failure wins: not the current seat, or stage `awaitingSettle` → `NOT_YOUR_TURN`; stage `drawnDecision` → `NOT_DRAWN_CARD` (as today); no character → `NO_POWER`; meter not full → `METER_NOT_FULL`; `canFire` false → `NO_TARGET`; args wrong → `BAD_POWER_ARGS`. Args are typed: `{ target: Seat }` for Freeze and Steal, `{ cards: CardId[] }` for Wildfire, absent for Shield; any other shape (including any args on Shield), or a target or card that fails the power's rules, is `BAD_POWER_ARGS`. A rejected move changes nothing and draws no RNG. An accepted fire empties the meter, adds 1 to `powersFired`, emits `meterChanged` then `powerFired { seat, characterId, powerId, target?, cards? }`, runs the power, and returns the turn to `awaitingSettle` with `after: 'choose'` on the same seat. No power ever empties a hand or ends a match. `legalPlays.canFirePower` is redefined as: own turn, stage `choose`, meter twist on, full meter, a character, and `canFire`. `legalPlays` adds `powerTargets: Seat[]`, `powerCards: CardId[]` (cards Wildfire may burn) and `fireBlock: 'noTarget' | 'noCards' | 'shielded' | null`, set exactly when every `canFirePower` condition holds except `canFire`. Each power computes `canFire`, targets and burnable cards from public seat state plus the firer's own hand only, so the view based `legalPlays` and the state based check always agree (spec 0002 AC-18); a property test asserts it.
- **AC-3**: Freeze. Valid targets: any other seat that is neither `frozen` nor `shielded`. The target becomes `frozen` (event `frozen { seat, by }`). The skip lives in `beginTurn`: when a turn would begin for a frozen seat, it does not. Events in order: if a penalty stack is pending, the seat takes it (`penaltyTaken`, as a normal take, and its stats count it), then `frozen` clears (no event of its own), `turnSkipped { seat, reason: 'freeze' }`, then `beginTurn` moves on to the next seat in play order (honoring `direction`). A frozen skip emits no `turnStarted` and does not add to `turnCount`, like a Block skip. If taking the stack ends the match (a cap), the skip stops there. A Block that skips a frozen seat does not use up the freeze. The `penaltyStacked.target` already emitted is not corrected. Freeze plus a stack on the same seat is intended: that seat always draws. `turnSkipped` gains an optional `reason?: 'freeze'`; absent means a Block skip, so the golden Classic replay stays identical.
- **AC-4**: Wildfire. `powerCards` is every card in the seat's hand whose color equals `activeColor` (numbers, Block, Flip and +2; never Prism, Prism +4 or Bomb, which have no color). Wildfire always leaves at least 2 cards, so the play that may follow in the same turn can never go out. Fireable when `powerCards` is not empty and the hand holds 3 or more cards. Args name 1 or 2 distinct cards from `powerCards`, and at most `hand.length − 2`. The cards leave the hand and are spliced into the discard pile just under the top card (`discard.splice(discard.length − 1, 0, ...cards)`, so the last arg sits nearest the top), so the top card and active color do not change. Their actions do not trigger. Wildfire never opens a BLITZ! window (the hand never reaches 1) and does not touch `cardsPlayed`, chain stats or `longestChain`. A later reshuffle recycles burned cards like any other discard.
- **AC-5**: Steal. Valid targets: any other seat with `meter ≥ 1` that is not `shielded`. The firer's meter (already 0 from the fire) becomes `min(target.meter, meterMax − 1)` and the target's becomes 0. Both `meterChanged` events are always emitted, target first, even when a value does not move. Stealing from a full rival disarms it. Steal never arms the firer.
- **AC-6**: Shield. Fireable when the seat is not already `shielded`. The seat becomes `shielded` (event `shieldUp { seat }`) until the end of its next turn that starts after the fire, or until it bounces a stack, whichever comes first (event `shieldDown { seat, reason: 'bounced' | 'expired' }`). The counter (`shield: 2` at fire) drops by 1 in `beginTurn` each time a turn leaves this seat, and also when a Block skips this seat (a skipped turn counts as that turn), so a shield never outlasts one round of rivals plus your next turn. While shielded the seat cannot be targeted (it is never in another seat's `powerTargets`). When a shielded seat takes a pending penalty (a `draw` while a stack is aimed at it, or a timeout once #11 exists), it draws nothing. Events in order: `penaltyBounced { from, to, amount }`, `shieldDown { reason: 'bounced' }` (shield to 0), then the turn passes with the stack, same amount, still pending on the new current seat, which may answer it (earning the usual +1 meter) or take it. A bounce is not a `penaltyTaken` and counts in no stat. Bounces can chain: into a frozen seat (it takes the stack and is skipped, AC-3) or into another shielded seat (it bounces again; finite, since each bounce drops a shield). A stack forced by a seat going out on a +2 or +4 is never bounced: the match is ending and a bounce would change the placings. Firing Shield while already facing a stack and then taking it bounces it at once.
- **AC-7**: Simulation. `simulate`'s random legal policy, with characters assigned, fires half the time `canFirePower` is true, choosing a uniform random target, or 1 or 2 uniform random burnable cards within the limit. 1000 seeded matches at 2, 3 and 4 seats, each seat given a character by the arena rotation (AC-22), all reach `phase: 'over'` with no rejected move, card conservation after every move, `0 ≤ meter ≤ meterMax`, no fire whose events include `matchOver`, every hand at 2 or more after a Wildfire, no seat going out on a turn in which it fired Wildfire, `canFirePower` and `powerTargets` from the view matching the state checks, and no seat both `frozen` and `shielded`, inside the existing 10 second Jest budget. `createMatch` given any non null character while the meter twist is off throws (setup error).

*Picking a character*
- **AC-8**: Who gets which character. In Blitz the runner resolves characters before `createMatch` from a characters stream (`deriveSeed(seed, CHARACTER_STREAM)`, a constant distinct from the seat streams and `LINEUP_STREAM`): seat 0 takes the `character` param, or a uniform random pick from `CHARACTER_IDS` when it is `random`. Then seats 1 to 3 in order take their bot's `favorite` (Volt `frostbyte`, Nova `aegis`, Pixel none) if still free, else a uniform random pick from the free ones. The same seed and params always give the same characters. In Classic every seat's character is null.
- **AC-9**: Home tile. The Mode row holds the two mode chips plus a compact character tile (testID `character-tile`) on its right that shows your pick's emblem (a Random emblem for `random`). Home gains no row and still fits 375 × 667 with no scrolling in the production variant. In Blitz, tapping the tile opens the picker. In Classic the tile dims, is disabled, and reads "Characters are Blitz only" (as its label and as the hint line under it); the layout never shifts between modes. Role `button`, label "Character, {name}". A cold launch picks `random`. The pick lives in `setupStore` with spec 0006 AC-5 session memory.
- **AC-10**: Picker. A form sheet route `/characters` lists five rows in order: Random, Frostbyte, Ember, Glitch, Aegis (testIDs `character-random`, `character-frostbyte`, and so on). Each row shows the emblem, the name, the power name and its one line text (the Random row: "A surprise every match"). It is a `radiogroup` of `radio` rows with `checked` on the current pick. Tapping a row sets the pick and closes the sheet. Every row is at least 44 tall.
- **AC-11**: Route and reporting. Play pushes `character` with `mode`, `seats` and `difficulty`. `/match` accepts `character=random|frostbyte|ember|glitch|aegis`; missing or invalid means `random`. Restart and Rematch keep the param and resolve again by AC-8 with their seed. The Sentry `setup` carries `character` and the resolved `characters` array.

*Firing in a match*
- **AC-12**: Fire control. In Blitz your `BlitzMeter` gains your character's emblem beside it. When `legal.canFirePower` is true it pulses and becomes a button (testID `fire-power`, label "Fire {power}"). Tapping it enters aim mode for your power, sending nothing yet. Freeze and Steal: valid rival chips (from `powerTargets`) glow and others dim; tapping a glowing chip fires at it. Shield: a confirm button "Shield up" fires. Wildfire: see AC-13. Every aim mode shows a Back button (testID `power-cancel`) that leaves the meter full. Aim mode also ends with nothing sent on pause, any change to `view.hand`, or the stage leaving `choose`. While aiming, the hand cannot start a slide or flick; while a slide is in progress the meter cannot be tapped. When the meter is full but `fireBlock` is non null, the meter stays dim and a tap shows the reason line ("No rival to hit", "No cards of this color", "Shield already up") for 1.5 s and sends nothing.
- **AC-13**: Wildfire aim. Cards in `powerCards` glow; the rest dim. Tapping a glowing card toggles it, up to 2 and at most `hand.length − 2`; once the limit is reached, unselected cards dim. A confirm button "Burn" (testID `power-confirm`) is enabled with 1 or more selected and fires. BLITZ! is unaffected by aim mode.
- **AC-14**: Fire moment. Every `powerFired` (yours or a rival's) plays a cut in banner across the table (the firer's emblem, its color, the power name in caps, "FREEZE!", 500 ms), then the power's own effect where it lands (500 ms): ice crust forming on the frozen seat's chip or your hand edge; the burned cards flying from the hand in flames and tucking under the top card; meter cells streaming from the target's pips to the firer's meter; a hex ring rising around the shielded seat. The `powerFired` budget is 1000 ms (the turn clock restarts after it, per spec 0002). `turnSkipped` with `reason: 'freeze'` shatters the ice inside its existing budget. `penaltyBounced` plays the ring flashing and the stack badge sliding to the next seat in 600 ms (its budget). Effects follow spec 0003's tier rules and particle limits. With Reduce Motion on, the banner and effects are short fades within the same budgets. Each fire is announced politely to screen readers ("Volt fired Freeze at you").
- **AC-15**: Status on the table. A frozen seat shows an ice overlay on its chip (or along your hand's top edge for you) until the skip. A shielded seat shows a hex ring around its chip (or around your meter) until `shieldDown`. Both come from `view.seats[i].frozen` and `.shielded` and are in the accessibility labels ("frozen", "shielded").
- **AC-16**: Reading rivals. In Blitz each rival `PlayerChip` shows its character emblem. A long press (400 ms) opens an info card (testID `rival-info-{seat}`) with the name, power name and one line text, which closes on release or after 3 s. The chip's accessibility label adds the character and power ("Volt, Aggro, Frostbyte, Freeze, 5 cards, meter 3 of 5, shielded, their turn"). Classic chips are unchanged.
- **AC-17**: Accessible firing. The `fire-power` control offers the accessibility action "Fire {power}" (enters aim mode). In aim mode each valid rival chip offers "Target with {power}", each burnable card offers "Burn" or "Unburn", and the confirm and Back buttons are focusable with their labels. Each sends exactly what the touch path sends. The aim mode is announced ("Freeze, choose a rival").
- **AC-18**: Result line. In Blitz the result panel adds "Powers fired" for you, the `matchOver` stats value `powersFired`. `ResultSummary.powersFired` is null in Classic and the line is not rendered.

*Bots*
- **AC-19**: Bot fire step. In Blitz in stage `choose`, when `legal.canFirePower` is true, the bot first builds fire candidates: one per entry in `powerTargets` (Freeze, Steal) in seat order; for Wildfire every 1 card and 2 card burn within the limit (cards in hand order, pairs in hand order, the 2 card ones only if the hand allows); for Shield one. Each is scored (AC-20). The best fires if its score is at least the personality's `fireAt`; otherwise the bot goes on to its normal `choose` decision. `slip` applies here as in spec 0005 (a slip picks uniformly from the fire candidates plus "hold"). With `powerAim: 'random'` (Easy) the bot keeps its fire or hold decision but replaces the target or burn with a uniform random legal one. RNG order in the fire step: the slip roll, then (if no slip) Pixel's noise per candidate in candidate order, then (if firing with `powerAim: 'random'`) the random target pick. A hold goes straight on to the normal `choose` decision, which makes all its usual rolls. After a fire's `settle` the bot decides `choose` as usual. The fire step runs only when `canFirePower` is true, so with characters null, or a blocked power, it draws nothing from the RNG.
- **AC-20**: Fire scoring. Terms (all in `STYLES`, tunable): Freeze scores `freezeThreat × max(0, 8 − target.handCount)` plus `freezeNext` if the target is `seatAfter(current, 1)` by the view's `direction`; Steal scores `stealPerCell × target.meter` plus `stealArmed` if the target's meter is full; Wildfire scores `burnPerCard × n` plus `burnPoints × the burned cards' points`; Shield scores `shieldStack × penalty.amount` when a stack is aimed at the bot, else `shieldThreat × the number of rivals with meter ≥ 3 whose power is Freeze or Steal`. Starting values:

  | Term | Volt | Nova | Pixel |
  |---|---|---|---|
  | `fireAt` | 1 | 4 | 2 |
  | `freezeThreat` | 1 | 0.75 | 0.5 |
  | `freezeNext` | 2 | 1 | 0 |
  | `stealPerCell` | 1 | 1.5 | 1 |
  | `stealArmed` | 2 | 3 | 1 |
  | `burnPerCard` | 2 | 2.5 | 2 |
  | `burnPoints` | 0.1 | 0.2 | 0 |
  | `shieldStack` | 1 | 2 | 1 |
  | `shieldThreat` | 0.5 | 1.5 | 0.5 |

  Pixel's noise applies as on plays. New dial `powerAim`: Easy `'random'`, Normal and Hard `'best'`.
- **AC-21**: Earlier suites untouched. Classic bots make exactly the same moves at the same `at` as before. The spec 0007 Blitz arena suites (AC-21 there) keep pinned twists and run with every `characterId` null, and pass with no tuning change.
- **AC-22**: Balance arena. A new suite runs 4 seat all bot Blitz tables (twists pinned to `{ chains: true, meter: true }`) at Normal over 1000 seeds. Personalities sit as spec 0005 AC-12. Characters skip AC-8 and rotate: seat i takes `CHARACTER_IDS[(i + seed) % 4]`, so each character sits in every seat equally and meets every personality. A win means the match ended with reason `'out'` and that character's seat is the one that went out. Matches ending on a cap (`turnCap`, `matchCapMs`) stay in the 1000 but give no character a win, and their count is reported. Each character's win rate (wins over 1000) is between 20% and 30%. Also counted and reported (not asserted): fires per match and the share of each power's fires per personality. Tuning to pass may change only the new AC-20 terms and `powerAim`; no existing `STYLES` or `SKILLS` value changes, so AC-21 holds. If the band cannot be met by bot tuning, the power rules come back to `/architect`; the test never changes to fit.

*Bomb (a contract for #12; built and tested when the bomb slot is built)*
- **AC-25**: Powers and the Hot Potato Bomb (spec 0002 AC-24). Firing a power never passes the bomb (only a play or a winning slam does), and the fuse keeps burning through the fire's budget. A frozen holder's skip keeps the bomb on it, so freezing the holder is an intended combo. Shield does not touch the blast: a shielded holder still draws 4, and the shield stays up. Freeze and Steal may target the holder like any seat. A Bomb card is never burnable (AC-4). Bots score no bomb terms in this feature; #12 may add them.

*Proof*
- **AC-23**: Smoothness. On the iPhone 11 in `pnpm start:go:perf`, a 4 seat Blitz match with at least one fire of each power shows under 1% janky frames on `JankMonitor`. Aim mode highlights are discrete state changes; the banner, ice, flames, cell stream and ring run on the UI thread.
- **AC-24**: Playtest. You play at least 4 Blitz matches on the iPhone, one as each character, and confirm: picking and firing feel clear, every power reads at a glance when a rival fires it, aim mode never fires by accident, and no power feels like it wins by itself.

## Decision

**Chosen option**: Option 1: a fixed roster of four characters with one power each, fired from the meter as a two step aim, with powers as an engine registry and bots firing through a scored fire step.

Characters are data (`CHARACTERS` in the engine for rules, `CharacterLook` tokens for looks), powers plug into the existing `firePower` seam, the runner resolves picks from the seed, and bots get one extra decision before their normal turn.

**Implementation skills**:
- `expo-router` (`expo/skills`, `.agents/skills/expo-router/`): the `/characters` form sheet route and the new `character` param.
- `expo-animation` (`expo/skills`, `.agents/skills/expo-animation/`): the aim mode, long press info card, cut in banner timing, press feedback.
- `reanimated-skia-performance` (`andreev-danila/skills`, `.agents/skills/reanimated-skia-performance/`): shared values for the effects, jank checks. Use only what fits Reanimated 4.7, worklets 0.13 and Skia 2.14.
- `react-native-skia` (`tristanmanchester/agent-skills`, `.agents/skills/react-native-skia/`): ice, flame, cell stream and hex ring effects.
- `game-ui-ux` (`gamedev-skills/awesome-gamedev-agent-skills`, `.agents/skills/game-ui-ux/`): fire control placement in the thumb zone, status readability, HUD events.
- `impeccable` (`pbakaus/impeccable`, `.agents/skills/impeccable/`): critique of the emblems, picker sheet and fire moment.

**Calls made in the design pass** (pick, why, runner up):
- Shield lasts until the end of the shielded seat's next turn, not until it starts: a stack can only be aimed at you during your own turn, so a shield that dropped as your turn began could never bounce one. Runner up: a fixed number of rival turns (harder to read).
- Shielded seats are untargetable rather than "absorb and break": Shield is public, so no player would aim at it anyway, and untargetable removes a trap. Runner up: absorb the power and break.
- Firing is allowed while facing a stack: it is the moment Shield (and Freeze on the next seat) matters most. Runner up: fire only on a clean turn.
- Aim mode for every power, even Shield and 2 seat targets: one accidental tap on a pulsing meter must never spend a full meter. Runner up: Shield fires on the first tap.
- `test.surge` is removed, not hidden: every non null id is now a real character, and a hidden test power would be a fifth code path. Runner up: keep it behind a test only id.
- A bot fire step before `choose`, not fire mixed into the play candidates: firing is free and keeps the turn, so it should not compete against plays on one score scale. Runner up: one candidate list.
- The engine reports `fireBlock` so the UI never repeats power rules to explain a dim meter.
- `SeatState` stores the shield as `shield: 0 | 1 | 2` (own turn ends left) so it can expire after your next turn; the view still exposes the confirmed `shielded: boolean`.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

### Data model sketch (confirmed)

All plain JSON in memory. Nothing is persisted.

| Entity | Fields | Lives in | Notes |
|---|---|---|---|
| `CharacterId` | `'frostbyte' \| 'ember' \| 'glitch' \| 'aegis'` | `src/engine/characters.ts` | `CHARACTER_IDS` in this order |
| `PowerId` | `'freeze' \| 'wildfire' \| 'steal' \| 'shield'` | `src/engine/characters.ts` | |
| `CHARACTERS` | `Record<CharacterId, { powerId: PowerId }>` | engine | 1:1 character to power |
| `Power` (registry entry) | `canFire(state, seat): boolean`, `targets(state, seat): Seat[]`, `burnable(state, seat): CardId[]`, `fire(ctx, seat, args): ErrorCode \| null` | `src/engine/rules/powers/` (one file per power plus `index.ts`) | replaces `testSurge` in `meter.ts` |
| `FirePowerMove` (narrowed) | `args?: { target: Seat } \| { cards: CardId[] }` | `src/engine/types.ts` | was `Json`; still plain JSON |
| `SeatState` (extended) | `characterId: CharacterId \| null`, `frozen: boolean`, `shield: 0 \| 1 \| 2` | engine | `shield` counts own turn ends left |
| `SeatView` / `PlayerView` (extended) | `frozen: boolean`, `shielded: boolean` (`shield > 0`) per seat and own | `src/engine/view.ts` | both public; the `shield` counter itself is never exposed |
| `LegalPlays` (extended) | `powerTargets: Seat[]`, `powerCards: CardId[]`, `fireBlock: 'noTarget' \| 'noCards' \| 'shielded' \| null` | engine | |
| Errors (new) | `NO_TARGET`, `BAD_POWER_ARGS` | `src/engine/errors.ts` | |
| Events (new or extended) | `powerFired` adds `powerId`, `target?`, `cards?`; new `frozen { seat, by }`, `shieldUp { seat }`, `shieldDown { seat, reason }`, `penaltyBounced { from, to, amount }`; `turnSkipped` adds optional `reason?: 'freeze'` (absent means Block) | engine | runner filters as today; burned cards are public; `powerFired.cards` is their only record |
| `CharacterLook` | `name`, `powerName`, `powerText`, `color` (a palette token), `icon` (`IconName`) | `src/ui/theme/tokens.ts` (`characters`), `docs/DESIGN.md` | drift test; Random has its own look |
| Character looks (proposed) | Frostbyte, Freeze, Cyan, `Snowflake` · Ember, Wildfire, Amber, `Fire` · Glitch, Steal, Magenta, `HandGrabbing` · Aegis, Shield, Lime, `ShieldChevron` · Random, Shuffle icon, white | tokens | names change in one line |
| `Icon` (extended) | adds `Snowflake`, `Fire`, `HandGrabbing`, `ShieldChevron`, `Shuffle` | `src/ui/Icon.tsx` | each imported on its own |
| `SetupValues` (extended) | `character: CharacterId \| 'random'` | `src/stores/setupStore.ts` | cold launch `'random'`; adds `setCharacter` |
| `MatchParams` / `MatchSetup` (extended) | `character: CharacterId \| 'random'` | `src/match/params.ts`, `runner.ts` | invalid → `'random'` |
| `CHARACTER_STREAM` | a u32 constant distinct from seats 0 to 3 and `LINEUP_STREAM` | `src/match/characters.ts` | resolution per AC-8 |
| `MatchStoreState` (extended) | `aim` is Hand and HUD local state, not the store; the store adds `fireBlock`, `powerTargets`, `powerCards` from the published legal plays | `src/stores/matchStore.ts` | |
| `ResultSummary` (extended) | `powersFired: number \| null` | runner | null in Classic |
| `BotProfile` (extended) | `favorite: CharacterId \| null` | `src/bots/roster.ts` | Volt `frostbyte`, Nova `aegis`, Pixel null |
| `StyleWeights` (extended) | `fireAt`, `freezeThreat`, `freezeNext`, `stealPerCell`, `stealArmed`, `burnPerCard`, `burnPoints`, `shieldStack`, `shieldThreat` | `src/bots/tuning.ts` | starting values in AC-20 |
| `SkillDials` (extended) | `powerAim: 'random' \| 'best'` | `src/bots/tuning.ts` | Easy random |
| Arena stats (extended) | per character: `wins`, `matches`, `fires`; per personality and power: `fires` | `src/bots/arena.ts` | counted by the arena |
| Tokens | cut in 500 ms, effect 500 ms, bounce 600 ms, info card long press 400 ms and timeout 3000 ms, reason line 1500 ms, `names.characters`, `names.fireBlock`, aim strings ("Shield up", "Burn", "Back"), "Characters are Blitz only", "Powers fired" | `tokens.ts` and `DESIGN.md` | |

### State transitions

- Seat freeze: `clear → frozen` (Freeze hits) `→ clear` (its next turn would begin: stack taken if pending, turn skipped). A Block skip leaves it frozen.
- Seat shield: `0 → 2` (fire) `→ 1` (the seat's turn ends, or a Block skips it) `→ 0` (the same again, `shieldDown expired`). Any state `> 0 → 0` on a bounce (`shieldDown bounced`). If fired while facing a stack and the seat takes it, `2 → 0` at once.
- Your fire control: `idle` (meter not full or no character) `→ blocked` (full, `fireBlock` set, dim, tap shows reason) `| ready` (pulsing) `→ aiming` (tap) `→ fired` (target tap or confirm) `| ready` (Back, pause, hand change, stage change).
- Bot turn in `choose`: `fire step` (only if `canFirePower`) `→ fire` (then `settle`, `choose` again with an empty meter) `| choose` (hold).

### Power resolution order inside one `firePower`

1. Check seat, stage, character, meter full, `canFire`, args. Reject with no change on any failure.
2. Meter to 0, `powersFired + 1`, `meterChanged`, `powerFired`.
3. The power: Freeze sets `frozen` and emits `frozen`. Wildfire removes the cards from the hand (the usual hand change bookkeeping) and splices them under the top card. Steal sets both meters and emits two `meterChanged`. Shield sets `shield = 2` and emits `shieldUp`.
4. `turn = { stage: 'awaitingSettle', after: 'choose' }`.

### API surface

| Function | Inputs | Output / effect | Called by | Errors |
|---|---|---|---|---|
| `apply(state, firePower)` (engine) | `seat`, `args?`, `at` | AC-2 to AC-6 | runner, bots via runner, simulate | `NOT_YOUR_TURN`, `NOT_DRAWN_CARD`, `NO_POWER`, `METER_NOT_FULL`, `NO_TARGET`, `BAD_POWER_ARGS`, `TWIST_DISABLED` |
| `legalPlays(view)` (extended) | `PlayerView` | adds `powerTargets`, `powerCards`, `fireBlock` | runner, bots, simulate | none |
| `createMatch` (unchanged signature) | `characters?: (CharacterId \| null)[]` | seats get characters | runner, arena, simulate | throws on unknown or duplicate id |
| `resolveCharacters(seed, mode, character, lineup)` (`src/match/characters.ts`) | seed, mode, your pick, bot ids by seat | `(CharacterId \| null)[]` per AC-8 | runner at match start | none (pure) |
| `runner.firePower(args?)` | target or cards | one `firePower` move stamped on JS | `ui/match` HUD aim mode, accessibility actions | not your `choose` turn → ignored; engine reject → meter shake plus Sentry breadcrumb |
| `parseMatchParams` (extended) | adds `character` | `MatchParams` | `/match` route | invalid → `random` |
| `/characters` route | none | form sheet picker, sets `setupStore.character` | Home tile | none |
| `PlayerChip` (extended) | optional `characterId`, `frozen`, `shielded`, `onLongPress` | emblem, overlays, label | `render/table` Opponents | absent → no emblem (Classic) |
| `CharacterEmblem` (`src/ui/`) | `id: CharacterId \| 'random'`, `size`, `dim?` | emblem view with baked glow | Home tile, picker, HUD, chips, banner | none |
| bot fire step (`src/bots/policy.ts`) | view, dials, style, rng | a `firePower` move or hold | bot policy | none (pure) |

### Value sourcing

| Action | Value | Source |
|---|---|---|
| Home tile | current pick, emblem | `setupStore.character` and `characters` tokens |
| Home tile | dim in Classic | `setupStore.mode` |
| Play | `character` param | `setupStore.character` |
| match start | each seat's character | `resolveCharacters` (AC-8): param, `CHARACTER_STREAM` from the match seed, bot `favorite` |
| match start | Classic characters | null for all seats |
| fire control | ready, blocked, reason | `legal.canFirePower`, `legal.fireBlock`, `names.fireBlock` |
| aim mode | valid targets, burnable cards | `legal.powerTargets`, `legal.powerCards` |
| aim mode | your power and its words | `view.characterId` → `CHARACTERS` power and `characters` tokens |
| Wildfire aim | selection limit | `min(2, hand.length − 2)` |
| arena | win | match `result.reason === 'out'` and the seat that went out |
| fire move | `at` | JS stamp at the target tap or confirm (spec 0004 AC-16) |
| Steal | firer's new meter | `min(target.meter, meterMax − 1)` |
| Shield bounce | next target, amount | `seatAfter(current, 1)` in play order, unchanged `penalty.amount` |
| frozen skip | stack to take | `penalty` on the frozen seat at its turn |
| cut in banner | emblem, color, power name | `powerFired.characterId` → tokens |
| effects | where they land | `powerFired.target`, `.cards`, `.seat`; chip and hand positions from `layout.ts` |
| budgets | 1000, 600 ms | `src/match/budget.ts` entries for `powerFired`, `penaltyBounced` |
| status overlays | frozen, shielded | `view.seats[i].frozen`, `.shielded`; own `view.frozen`, `view.shielded` |
| rival info card | name, power, text | `view.seats[i].characterId` → tokens |
| screen reader fire line | firer name, power, target | the seat's display name (bot name or "You"), tokens, `powerFired.target` |
| result line | powers fired | `matchOver` stats `powersFired` for seat 0 |
| bot pick | favorite | `BotProfile.favorite` |
| bot fire decision | scores, threshold, aim | `STYLES[personality]` (AC-20), `SKILLS[difficulty].powerAim`, `slip` |
| balance arena | characters by seat | `CHARACTER_IDS[(i + seed) % 4]` |
| Sentry setup | pick and resolved | `params.character`, resolved array |

### Key invariants

- Classic is unchanged move for move, engine and bots (AC-1, AC-21).
- No power empties a hand or ends a match, and Wildfire leaves at least 2 cards, so no seat goes out on a turn it fired Wildfire (AC-2, AC-4, AC-7).
- Character ids are unique per table, and null for every seat in Classic.
- A seat is never both `frozen` and `shielded` (a shielded seat can't be frozen, and a frozen seat never gets a turn to fire Shield before its skip).
- Steal never arms the firer, so no seat fires twice in a row from one meter.
- `render/` and `ui/` never import `bots/` or call power functions. They read `powerTargets`, `powerCards` and `fireBlock` from the store and send moves through `runner.firePower`.
- At most one of slide, accessibility chain, or aim mode is active at a time; none survives a turn change or pause.
- Character resolution is a pure function of seed and params, so a match replays from `(seed, params, moves)`.

### Security model

No accounts, network or stored data. Fairness only: every power reads and changes public state (meters, statuses, counts). Wildfire's burned cards become public as they go to the discard. `powerCards` comes from the firer's own view. Bots read only their own view (spec 0005); targeting uses public `handCount`, `meter`, `frozen`, `shielded` and `characterId`.

### Configuration required

None. No env vars, keys or new packages (the five icons come from the installed Phosphor package).

### Critical test scenarios

- Happy path: seeded Blitz match, you are Frostbyte with a full meter; tap the meter, tap Volt's chip; Volt is frozen, its next turn is skipped with `reason: 'freeze'`, the banner and ice play. Verifies **AC-3**, **AC-12**, **AC-14**.
- Freeze plus stack: a frozen seat facing a +2 stack draws 2 and is skipped. Verifies **AC-3**.
- Wildfire floor: 3 cards, all of the active color; only 1 can be selected, burning it leaves 2 and the top card is unchanged; with only 2 cards Wildfire cannot fire (`canFirePower` false, `fireBlock` `noCards`, reason line shown). Verifies **AC-4**, **AC-13**.
- Shield chains: a bounced stack lands on a frozen seat, which draws it and is skipped; a shielded seat Blocked twice loses its shield. Verifies **AC-3**, **AC-6**.
- Shield bounce: Aegis fires facing a +4 stack and takes it; the stack aims at the next seat, which answers with a +2. Verifies **AC-6**.
- Steal cap: Glitch steals from a full rival; firer at 4, rival at 0, no `powerArmed`. Verifies **AC-5**.
- Rejections: fire with a full meter but no burnable card → `NO_TARGET`; target a shielded seat → `BAD_POWER_ARGS`; neither changes state. Verifies **AC-2**.
- Accident guard: tap the meter then Back; nothing is sent and the meter stays full; pause during aim does the same. Verifies **AC-12**.
- Resolution: the same seed and `character=random` give the same characters; Volt takes Frostbyte unless you did. Verifies **AC-8**.
- Home fit: 375 × 667 with the tile, no scroll; Classic dims the tile with no layout shift. Verifies **AC-9**.
- Accessibility: "Fire Freeze", "Target with Freeze" sends the same move as touch. Verifies **AC-17**.
- Balance: every character's win rate is within 20% to 30%. Verifies **AC-22**.
- Untouched: Classic arena and the spec 0007 Blitz arena suites pass with no tuning change. Verifies **AC-21**.

## Build plan

Skateboard: the first slice makes every power real in the engine, the second makes it playable on your iPhone against bots that pick but don't fire yet, then bots learn to fire, then the feel.

1. [x] **Engine powers.** `characters.ts`, the power registry with Freeze, Wildfire, Steal and Shield, the narrowed args and `blitz` flag, `frozen` and `shield` on seats and views, the freeze skip in turn passing, the shield bounce in penalty taking, the new errors and events, `turnSkipped.reason`, `legalPlays` extensions, `createMatch` id checks, removing `test.surge` and moving its tests, the random policy firing, the property suite with characters, and `ENGINE_VERSION`. Confirm the golden Classic replay first. Satisfies **AC-1** to **AC-7**.
2. [ ] **Pick and fire, plain.** `setupStore.character`, the Mode row tile, the `/characters` form sheet, `parseMatchParams` and `MatchSetup.character`, `resolveCharacters` and bot favorites, Sentry setup, the five icons, `CharacterEmblem`, the emblem beside your meter, `runner.firePower`, aim mode for all four powers with Back and cancel rules, `fireBlock` reason line, accessibility fire actions, plain text banner only, the `powerFired` and `penaltyBounced` budgets, plain frozen and shielded markers, and the rival emblem on chips. Bots have characters but no fire step yet. Satisfies **AC-8** to **AC-13**, **AC-17**.
3. [ ] **Bots fire.** `favorite` and `powerAim`, the fire step and AC-20 scoring, the arena character rotation and counters, a measuring sweep of win rates before tuning, then the balance suite, plus checks that Classic and the spec 0007 Blitz arena suites pass with no tuning change. Satisfies **AC-19** to **AC-22**.
4. [ ] **Feel and HUD.** The cut in banner, the four landing effects, the ice shatter, the bounce effect, the frozen and shielded overlays, the long press info card and accessibility labels, Reduce Motion fades, screen reader fire lines, "Powers fired" on the result panel, and the new tokens, strings and visuals in `docs/DESIGN.md` and `tokens.ts`. Satisfies **AC-14** to **AC-16**, **AC-18**.
5. [ ] **Proof.** Component and runner tests for the scenarios above, a Maestro flow `e2e/powers.yaml` (pick a character on Home, fire Shield via accessibility actions, check the meter empties), the iPhone perf run with each power, the playtest as each character, and an Impeccable critique of the emblems, picker and fire moment (deferred, like spec 0004's, if no iOS simulator is available). Satisfies **AC-23**, **AC-24**.
6. [ ] **With #12 (not part of this build).** When the bomb slot is built, add engine tests that fire each power with a lit bomb (holder fires, holder frozen, shielded holder blown, Bomb never in `powerCards`). Satisfies **AC-25**.

## Consequences

**Positive**:
- The meter finally pays off; Blitz gets its signature moment and a reason to chain.
- Four powers with four jobs (attack, shed, steal, defend) give real character choice and readable rivals.
- Powers plug into the seam spec 0002 built; Classic and the spec 0007 numbers keep their meaning.
- The registry and looks split make the Profile unlocks (#16) just more data rows.

**Negative / tradeoffs**:
- Two taps to fire is slower than one; that is the price of never wasting a meter by accident.
- Freeze on a 2 seat table is a free extra turn, like a Block; the balance arena only tests 4 seats, so 2 seat feel relies on the playtest.
- Win rate balance depends on how well bots use each power; a power humans use better than bots may still feel strong.
- The emblem colors reuse the card colors, so a magenta emblem near the discard could be misread as the active color; the icon shape carries the meaning.
- Shield's "end of your next turn" duration is a little longer to explain than "until your turn".
- The spec 0007 Blitz arena suites now run with characters null, so they stop resembling a real Blitz match; the new balance suite covers the real one.

**Neutral**:
- `ENGINE_VERSION` changes; replays from before are marked old.
- `MatchSetup`, the route, Sentry setup and tests gain `character`.
- `turnSkipped` gains an optional `reason`, so existing Block handlers and the golden replay are untouched.
- The `noCards` reason line also covers a Wildfire hand under 3 cards ("No cards to burn" may read better; settle the wording in the Feel milestone).
- DESIGN.md gains emblems, overlays, the banner and the picker.

## Follow-up

- [ ] Confirm or rename the four characters (Frostbyte, Ember, Glitch, Aegis) in the spec review; names live in `tokens.ts`.
- [ ] #11 Shot Clock: aim mode must respect the turn clock (time out cancels aim); a timeout while shielded and facing a stack bounces it (AC-6).
- [ ] #10 Slam-In: a held `firePower` dropped by a slam leaves the meter full (spec 0002 AC-23); check aim mode resets when a slam takes the turn.
- [ ] #12 Hot Potato Bomb: build and test AC-25 (powers with a lit bomb); consider bot bomb terms (for example, Freeze the holder when the fuse is low).
- [ ] #13 Sound, music & haptics: a sound and haptic per power and for the bounce and shatter.
- [ ] #14 Tutorial: teach firing, aiming and reading rival statuses.
- [ ] #16 Profile, XP & unlocks: more characters as data rows; illustrated portraits can replace `CharacterEmblem` behind the same props.
- [ ] Revisit the balance band at 2 and 3 seats after the playtest.
