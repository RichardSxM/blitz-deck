// The rivals' policy (spec 0005, Decision procedure and RNG order). Each bot lists its legal
// candidates from its own view, scores them with its personality's style weights plus the
// awareness terms its difficulty allows, and plays the best one, unless a seeded slip makes
// it pick a random legal one. Pure: only the engine, only `view(state, seat)`, only the
// seeded stream it is handed, consumed in the documented order. With chains on (spec 0007),
// chain candidates come from the engine's `chainNext`, so no run or set rule is copied here.

import {
  burnLimit,
  cardOf,
  chainNext,
  COLORS,
  legalPlays,
  nextFloat,
  powerOf,
  randInt,
  slamTwin,
} from '../engine';
import type {
  Card,
  CardId,
  Color,
  MoveIntent,
  PlayerView,
  PlayMove,
  PowerArgs,
  RngState,
  Seat,
} from '../engine';
import { mostHeldColor } from './hand';
import { botProfile } from './roster';
import {
  AWARENESS,
  BOMB,
  LATE_CALL_MIN_MS,
  LATE_CALL_SPAN_MS,
  SKILLS,
  STYLES,
  THINK,
} from './tuning';
import type { BotId, BotPolicy, Difficulty, Personality, SkillDials, StyleWeights } from './types';

export type Candidate =
  | { kind: 'play'; card: CardId }
  /** Spec 0007 AC-18: 2 or more cards in play order, the last one lands on top. */
  | { kind: 'chain'; cards: CardId[] }
  | { kind: 'draw' }
  | { kind: 'keep' };

// ---------------------------------------------------------------------------
// Card classes (spec 0005, Card classes)

/** Skip, Flip, +2 and Wild +4. */
export function isAttack(card: Card): boolean {
  return (
    card.face === 'skip' ||
    card.face === 'reverse' ||
    card.face === 'draw2' ||
    card.face === 'wild4'
  );
}

/** Wild or Wild +4. */
export function isAnyWild(card: Card): boolean {
  return card.face === 'wild' || card.face === 'wild4';
}

function isNumber(card: Card): boolean {
  return typeof card.face === 'number';
}

/**
 * Spec 0007 AC-21: an action set is 2 or more colored actions of one type (Skip, Flip or +2).
 * Only a legal chain is ever passed here, so every card already shares the first one's face.
 */
export function isActionSet(ids: readonly CardId[]): boolean {
  const first = ids[0];
  if (ids.length < 2 || first === undefined) return false;
  const card = cardOf(first);
  return card.color !== null && !isNumber(card) && ids.every((id) => cardOf(id).face === card.face);
}

/** Spec 0007 AC-21: a chain made only of number cards. */
export function isNumberChain(ids: readonly CardId[]): boolean {
  return ids.length >= 2 && ids.every((id) => isNumber(cardOf(id)));
}

// ---------------------------------------------------------------------------
// Candidates

/** True while this seat owes its own turn decision (`choose` or `drawnDecision`). */
function ownDecision(v: PlayerView): boolean {
  const stage = v.turn.stage;
  return (
    v.phase === 'playing' &&
    v.current === v.seat &&
    (stage === 'choose' || stage === 'drawnDecision')
  );
}

/** The card in `next` that continues a run from `last` by `step` (same color, number ± 1). */
function runStep(next: readonly CardId[], last: CardId, step: 1 | -1): CardId | undefined {
  const from = cardOf(last);
  if (typeof from.face !== 'number') return undefined;
  const want = from.face + step;
  return next.find((id) => {
    const c = cardOf(id);
    return c.face === want && c.color === from.color;
  });
}

/** True when every card after the first is in `chainNext` of the cards before it. */
function walksLegally(v: PlayerView, chain: readonly CardId[]): boolean {
  for (let i = 1; i < chain.length; i++) {
    if (!chainNext(v, chain.slice(0, i)).includes(chain[i] as CardId)) return false;
  }
  return true;
}

function sameFacesAndColors(a: readonly CardId[], b: readonly CardId[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((id, i) => {
    const x = cardOf(id);
    const y = cardOf(b[i] as CardId);
    return x.face === y.face && x.color === y.color;
  });
}

/**
 * Spec 0007 AC-18: chain candidates in the fixed order. Runs per starter (up, then down, each
 * shortest first), then set groups (by first card in hand order, each length shortest first,
 * then each distinct last card), then repeats by face and color dropped. Empty unless chains
 * are on and the stage is `choose` (`chainNext` allows nothing else).
 */
function chainCandidates(v: PlayerView, cap: number | null): CardId[][] {
  const starters = legalPlays(v).playable.filter((id) => chainNext(v, [id]).length > 0);
  if (starters.length === 0) return [];
  const playable = legalPlays(v).playable;
  const max = cap ?? v.hand.length;
  const found: CardId[][] = [];

  // 1. Runs, going up then going down from each starter.
  for (const start of starters) {
    for (const step of [1, -1] as const) {
      const chain: CardId[] = [start];
      while (chain.length < max) {
        const next = runStep(chainNext(v, chain), chain[chain.length - 1] as CardId, step);
        if (next === undefined) break;
        chain.push(next);
        found.push([...chain]);
      }
    }
  }

  // 2. Set groups: each starter's same face partners (from `chainNext`), pooled in hand order.
  const groups: CardId[][] = [];
  for (const start of starters) {
    if (groups.some((g) => g.includes(start))) continue;
    const face = cardOf(start).face;
    const partners = chainNext(v, [start]).filter((id) => cardOf(id).face === face);
    if (partners.length === 0) continue;
    groups.push(v.hand.filter((id) => id === start || partners.includes(id)));
  }
  groups.sort((a, b) => v.hand.indexOf(a[0] as CardId) - v.hand.indexOf(b[0] as CardId));
  for (const pool of groups) {
    for (let length = 2; length <= Math.min(max, pool.length); length++) {
      const lasts: CardId[] = [];
      for (const last of pool) {
        if (lasts.some((l) => sameFacesAndColors([l], [last]))) continue;
        const first = pool.find((id) => id !== last && playable.includes(id));
        if (first === undefined) continue;
        const middle = pool.filter((id) => id !== first && id !== last).slice(0, length - 2);
        const chain = [first, ...middle, last];
        if (chain.length !== length || !walksLegally(v, chain)) continue;
        lasts.push(last);
        found.push(chain);
      }
    }
  }

  // 3. Drop repeats by face and color sequence.
  return found.filter((c, i) => !found.slice(0, i).some((e) => sameFacesAndColors(e, c)));
}

/**
 * Each playable card in hand order, then chains (spec 0007 AC-18, up to `skill.chainCap`
 * cards), then `draw` if allowed, then `keep` if allowed. In a drawn decision:
 * `[play drawn, keep]`, or `[keep]` alone. Empty when the seat owes no decision.
 */
export function candidates(v: PlayerView, skill: Pick<SkillDials, 'chainCap'>): Candidate[] {
  if (!ownDecision(v)) return [];
  if (v.turn.stage === 'drawnDecision') {
    return v.drawnCard === null
      ? [{ kind: 'keep' }]
      : [{ kind: 'play', card: v.drawnCard }, { kind: 'keep' }];
  }
  const legal = legalPlays(v);
  const list: Candidate[] = legal.playable.map((card) => ({ kind: 'play', card }));
  if (v.rules.twists.chains) {
    for (const cards of chainCandidates(v, skill.chainCap)) list.push({ kind: 'chain', cards });
  }
  if (legal.canDraw) list.push({ kind: 'draw' });
  if (legal.canKeep) list.push({ kind: 'keep' });
  return list;
}

// ---------------------------------------------------------------------------
// Scoring (spec 0005, Tuning and Awareness terms)

/** The seat `steps` places on from the current seat, in the current direction. */
function seatFrom(v: PlayerView, steps: number): Seat {
  const n = v.seats.length;
  return (((v.current + v.direction * steps) % n) + n) % n;
}

function handCountOf(v: PlayerView, seat: Seat): number {
  return v.seats[seat]?.handCount ?? 0;
}

interface Scorer {
  personality: Personality;
  style: StyleWeights;
  skill: SkillDials;
}

/**
 * The score of playing `ids` (1 card, or a chain in play order). A single card scores exactly
 * as in spec 0005, term by term in the same order, so Classic is unchanged (spec 0007 AC-20).
 * A chain (AC-19) scores its last card's single card terms once, `attack` per attack card, the
 * awareness terms once on the seat it hits, then the chain terms.
 */
function scorePlay(
  v: PlayerView,
  ids: readonly CardId[],
  sc: Scorer,
  count: number,
  moveAt: number,
): number {
  const { style, skill } = sc;
  const cards = ids.map(cardOf);
  const card = cards[cards.length - 1] as Card;
  const rest = v.hand.filter((c) => !ids.includes(c));
  let score = 0;

  if (isAttack(card)) {
    for (const c of cards) if (isAttack(c)) score += style.attack;
  } else if (isNumber(card)) score += style.number;
  else if (card.face === 'wild') {
    score += style.wildUntil !== null && v.hand.length <= style.wildUntil ? 1 : style.wild;
  }
  if (v.penalty) score += style.answer;

  // Resulting color: a colored card's own; a Wild's most held (or the active color), or,
  // under a random Wild color, always a change with no shed term.
  if (isAnyWild(card) && style.wildColor === 'random') {
    score += style.colorChange;
  } else {
    const result: Color = card.color ?? mostHeldColor(rest) ?? v.activeColor;
    if (result !== v.activeColor) score += style.colorChange;
    score += style.shed * rest.filter((c) => cardOf(c).color === result).length;
  }

  if (skill.awareness !== 'none') score = withAwareness(score, v, cards, sc, count);

  if (ids.length > 1) {
    score += style.chainCard * (ids.length - 1);
    if (isNumberChain(ids)) score += style.numberChain;
    if (isActionSet(ids)) score += style.actionSet * ids.length;
    if (rest.length === 0) score += style.goOut;
  }
  return withBomb(score, v, cards, sc, moveAt);
}

/**
 * `score` plus the awareness terms (spec 0005), once per play, judged on the seat after the
 * current one. In a chain an even number of Flips counts as no Flip, an odd number as one
 * (spec 0007 AC-19). Each term is added to the running score in the original order, so a
 * single card's float sum is bit for bit what it was (AC-20).
 */
function withAwareness(
  start: number,
  v: PlayerView,
  cards: readonly Card[],
  sc: Scorer,
  count: number,
): number {
  const { skill } = sc;
  const card = cards[cards.length - 1] as Card;
  const n = v.seats.length;
  const hitCount = handCountOf(v, seatFrom(v, 1));
  const flips = cards.filter((c) => c.face === 'reverse').length;
  const flip = card.face === 'reverse' && flips % 2 === 1;
  const face = card.face;
  let score = start;
  const actsAsSkip = face === 'skip' || (flip && n === 2);
  if (sc.personality === 'cautious') {
    // Nova hold lift, replacing the attack bonus for it.
    if (face === 'draw2' || face === 'wild4') {
      if (hitCount === 1) score += AWARENESS.holdLift1;
      else if (hitCount === 2) score += AWARENESS.holdLift2;
    }
  } else if (actsAsSkip || face === 'draw2' || face === 'wild4') {
    if (hitCount === 1) score += AWARENESS.attackBonus1;
    else if (hitCount <= AWARENESS.lowHand) score += AWARENESS.attackBonus2;
  }

  if (skill.awareness !== 'all') return score;
  if (flip && n > 2) {
    // A Flip hands the turn to the previous seat and turns it away from the next one.
    if (handCountOf(v, seatFrom(v, -1)) <= AWARENESS.lowHand) score += AWARENESS.redirectToLow;
    if (hitCount <= AWARENESS.lowHand) score += AWARENESS.redirectAwayFromLow;
  }
  if (v.hand.length <= AWARENESS.endgameHand && isAnyWild(card) && count > 1) {
    score += AWARENESS.endgameWild;
  }
  const rivalLow = v.seats.some((s, seat) => seat !== v.seat && s.handCount <= AWARENESS.lowHand);
  if (rivalLow) {
    const points = cards.reduce((sum, c) => sum + c.points, 0);
    score += points / AWARENESS.shedPointsDivisor;
  }
  return score;
}

/**
 * The seat that takes the next turn after `cards` are played by the current seat: skips and
 * Flips as the engine counts them (spec 0007 AC-19), then past any frozen seat (spec 0008 AC-3).
 * It is the current seat itself when the play gives it another turn. Built on `seatFrom`, the
 * awareness terms' seat after helper.
 */
function receiverOf(v: PlayerView, cards: readonly Card[]): Seat {
  const n = v.seats.length;
  let flips = 0;
  let skips = 0;
  for (const c of cards) {
    if (c.face === 'skip' || (c.face === 'reverse' && n === 2)) skips += 1;
    else if (c.face === 'reverse') flips += 1;
  }
  const sign = flips % 2 === 1 ? -1 : 1;
  let steps = sign * (Math.min(skips, n - 1) + 1);
  for (let k = 0; k < n && v.seats[seatFrom(v, steps)]?.frozen; k++) steps += sign;
  return seatFrom(v, steps);
}

/** The bomb is lit on this bot and its difficulty is aware of it (spec 0011 AC-4). */
function awareHolder(v: PlayerView, sc: Scorer): boolean {
  return sc.skill.awareness !== 'none' && v.bomb !== null && v.bomb.holder === v.seat;
}

/**
 * `score` plus the bomb terms (spec 0011 AC-4), added after every other term so a play with
 * no bomb in view and no Bomb card scores exactly as before. Draws no RNG.
 */
function withBomb(
  start: number,
  v: PlayerView,
  cards: readonly Card[],
  sc: Scorer,
  moveAt: number,
): number {
  const awareness = sc.skill.awareness;
  if (awareness === 'none') return start;
  let score = start;
  const bomb = v.bomb;
  if (bomb === null) {
    if (awareness === 'all' && cards.some((c) => c.face === 'bomb')) {
      if (handCountOf(v, receiverOf(v, cards)) <= AWARENESS.lowHand) score += BOMB.lightToLow;
    }
    return score;
  }
  if (bomb.holder !== v.seat) return score;
  score += BOMB.passBonus;
  if (bomb.explodesAt !== null && bomb.explodesAt - moveAt <= BOMB.lowFuseMs) {
    score += BOMB.lowFuseBonus;
  }
  if (awareness === 'all') {
    const to = receiverOf(v, cards);
    if (to !== v.seat && handCountOf(v, to) <= AWARENESS.lowHand) score += BOMB.passToLow;
  }
  return score;
}

function scoreOne(v: PlayerView, c: Candidate, sc: Scorer, count: number, moveAt: number): number {
  if (c.kind === 'play') return scorePlay(v, [c.card], sc, count, moveAt);
  if (c.kind === 'chain') return scorePlay(v, c.cards, sc, count, moveAt);
  if (c.kind === 'draw') return v.penalty ? -v.penalty.amount : sc.style.draw;
  return 0;
}

function scorerFor(id: BotId, difficulty: Difficulty): Scorer {
  const personality = botProfile(id).personality;
  return { personality, style: STYLES[personality], skill: SKILLS[difficulty] };
}

/**
 * The style score of each candidate, in candidate order, without noise (for tests and tuning).
 * `moveAt` is the move's planned time (spec 0011 AC-4), `v.now` by default.
 */
export function scoreCandidates(
  id: BotId,
  difficulty: Difficulty,
  v: PlayerView,
  moveAt: number = v.now,
): number[] {
  const sc = scorerFor(id, difficulty);
  const list = candidates(v, sc.skill);
  return list.map((c) => scoreOne(v, c, sc, list.length, moveAt));
}

// ---------------------------------------------------------------------------
// The fire step (spec 0008 AC-19, AC-20)

/** One way to fire: the power's args (`undefined` for Shield). */
export type FireCandidate = { args: PowerArgs | undefined };

/**
 * Fire candidates in the fixed order: one per `powerTargets` entry (Freeze, Steal); every 1
 * card burn in hand order, then every 2 card burn in pair order when the limit allows
 * (Wildfire); one for Shield. Empty unless `canFirePower`.
 */
export function fireCandidates(v: PlayerView): FireCandidate[] {
  const legal = legalPlays(v);
  if (!legal.canFirePower || v.characterId === null) return [];
  const power = powerOf(v.characterId);
  if (power === 'freeze' || power === 'steal') {
    return legal.powerTargets.map((target) => ({ args: { target } }));
  }
  if (power === 'wildfire') {
    const cards = v.hand.filter((id) => legal.powerCards.includes(id));
    const list: FireCandidate[] = cards.map((id) => ({ args: { cards: [id] } }));
    if (burnLimit(v.hand.length) >= 2) {
      cards.forEach((a, i) => {
        for (const b of cards.slice(i + 1)) list.push({ args: { cards: [a, b] } });
      });
    }
    return list;
  }
  return [{ args: undefined }];
}

/** Rivals with a meter of 3 or more whose power can hit this seat (Freeze or Steal). */
function armingRivals(v: PlayerView): number {
  return v.seats.filter((s, seat) => {
    if (seat === v.seat || s.characterId === null || s.meter < 3) return false;
    const power = powerOf(s.characterId);
    return power === 'freeze' || power === 'steal';
  }).length;
}

/** AC-20: a fire candidate's style score, without noise. */
function scoreFire(v: PlayerView, c: FireCandidate, style: StyleWeights): number {
  const args = c.args;
  if (args && 'target' in args) {
    const target = v.seats[args.target];
    if (!target) return 0;
    if (v.characterId !== null && powerOf(v.characterId) === 'freeze') {
      const threat = style.freezeThreat * Math.max(0, 8 - target.handCount);
      return threat + (args.target === seatFrom(v, 1) ? style.freezeNext : 0);
    }
    const armed = target.meter >= v.rules.meterMax ? style.stealArmed : 0;
    return style.stealPerCell * target.meter + armed;
  }
  if (args && 'cards' in args) {
    const points = args.cards.reduce((sum, id) => sum + cardOf(id).points, 0);
    return style.burnPerCard * args.cards.length + style.burnPoints * points;
  }
  if (v.penalty) return style.shieldStack * v.penalty.amount;
  return style.shieldThreat * armingRivals(v);
}

/** The fire scores of each candidate, in candidate order, without noise (for tests and tuning). */
export function scoreFireCandidates(id: BotId, v: PlayerView): number[] {
  const style = STYLES[botProfile(id).personality];
  return fireCandidates(v).map((c) => scoreFire(v, c, style));
}

/**
 * AC-19, in the fixed RNG order: the slip roll (and its uniform pick over the candidates plus
 * hold), else Pixel's noise per candidate in order, then the best fires at `fireAt` or more;
 * a fire under `powerAim: 'random'` then re-aims at a uniform random candidate (Shield has no
 * aim, so it draws nothing there). Returns null for a hold. Draws nothing when the power
 * cannot fire.
 */
function fireStep(v: PlayerView, sc: Scorer, rng: RngState): MoveIntent | null {
  const list = fireCandidates(v);
  if (list.length === 0) return null;
  let pick: FireCandidate | null;
  if (nextFloat(rng) < sc.skill.slip) {
    pick = list[randInt(rng, list.length + 1)] ?? null;
  } else {
    pick = null;
    let bestScore = -Infinity;
    for (const c of list) {
      let score = scoreFire(v, c, sc.style);
      if (sc.style.noise > 0) score += sc.style.noise * nextFloat(rng);
      if (score > bestScore) {
        pick = c;
        bestScore = score;
      }
    }
    if (bestScore < sc.style.fireAt) pick = null;
  }
  if (pick === null) return null;
  if (sc.skill.powerAim === 'random' && pick.args !== undefined) {
    pick = list[randInt(rng, list.length)] as FireCandidate;
  }
  return pick.args === undefined
    ? { type: 'firePower', seat: v.seat }
    : { type: 'firePower', seat: v.seat, args: pick.args };
}

// ---------------------------------------------------------------------------
// The decision, in the fixed RNG order

function decide(
  v: PlayerView,
  list: Candidate[],
  sc: Scorer,
  rng: RngState,
  moveAt: number,
): Candidate {
  // Step 0: one candidate, no draws at all.
  if (list.length === 1) return list[0] as Candidate;
  // Spec 0011 AC-4: holding the bomb, Normal and Hard always play a playable drawn card (keeping
  // it can never pass the bomb). No draws.
  if (v.turn.stage === 'drawnDecision' && awareHolder(v, sc)) {
    const drawn = list.find((c) => c.kind === 'play');
    if (drawn) return drawn;
  }
  // Steps 1 and 2: the slip roll, then a uniform pick when it slipped.
  if (nextFloat(rng) < sc.skill.slip) return list[randInt(rng, list.length)] as Candidate;

  if (v.turn.stage === 'drawnDecision') {
    // Step 3: no scoring. Keep rolls only for the kinds the style names.
    const drawn = list.find((c) => c.kind === 'play');
    const keep = list.find((c) => c.kind === 'keep') as Candidate;
    if (!drawn || drawn.kind !== 'play') return keep;
    const kinds = sc.style.keepDrawnKinds;
    const rolls = kinds === 'any' || (kinds === 'actions' && !isNumber(cardOf(drawn.card)));
    if (rolls && nextFloat(rng) < sc.style.keepDrawn) return keep;
    return drawn;
  }

  // Step 2, scored: noise draws (one per candidate, in order) only when the style has noise.
  let best = list[0] as Candidate;
  let bestScore = -Infinity;
  for (const c of list) {
    let score = scoreOne(v, c, sc, list.length, moveAt);
    if (sc.style.noise > 0) score += sc.style.noise * nextFloat(rng);
    if (score > bestScore) {
      best = c;
      bestScore = score;
    }
  }
  return best;
}

function toIntent(v: PlayerView, c: Candidate, sc: Scorer, rng: RngState): MoveIntent {
  if (c.kind === 'draw') return { type: 'draw', seat: v.seat };
  if (c.kind === 'keep') return { type: 'keep', seat: v.seat };
  const cards = c.kind === 'chain' ? [...c.cards] : [c.card];
  const intent: Omit<PlayMove, 'at'> = { type: 'play', seat: v.seat, cards };
  // Step 4: the Wild color (a Wild never chains, so only a single card can be one).
  if (c.kind === 'play' && isAnyWild(cardOf(c.card))) {
    const rest = v.hand.filter((id) => id !== c.card);
    const held = sc.style.wildColor === 'mostHeld' ? mostHeldColor(rest) : null;
    intent.color = held ?? (COLORS[randInt(rng, COLORS.length)] as Color);
  }
  // Step 5: BLITZ! on a play that leaves exactly 1 card. In Classic every play is one card,
  // so this is the 2 card hand rule exactly (spec 0007 AC-19).
  if (v.hand.length - cards.length === 1) intent.blitz = nextFloat(rng) >= sc.skill.blitzMiss;
  return intent;
}

/**
 * A rival's engine `Policy`. On its own turn (`choose` or `drawnDecision`) it always returns a
 * legal move; otherwise null. It never sends `callBlitz`: late calls are the runner's, through
 * `lateCallDelay` (AC-9).
 */
export function makeBotPolicy(id: BotId, difficulty: Difficulty): BotPolicy {
  return policyWithSkill(id, SKILLS[difficulty]);
}

/** `makeBotPolicy` with explicit skill dials, for tests and tuning sweeps. */
export function policyWithSkill(id: BotId, skill: SkillDials): BotPolicy {
  const personality = botProfile(id).personality;
  const sc: Scorer = { personality, style: STYLES[personality], skill };
  return (v, rng, moveAt = v.now) => {
    // Spec 0008 AC-19: the fire step comes first and keeps the turn; a hold goes on below.
    const fire = fireStep(v, sc, rng);
    if (fire) return fire;
    const list = candidates(v, skill);
    if (list.length === 0) return null;
    return toIntent(v, decide(v, list, sc, rng, moveAt), sc, rng);
  };
}

/** This seat holds the lit bomb (spec 0011 AC-4). */
export function holdsBomb(v: PlayerView): boolean {
  return v.bomb !== null && v.bomb.holder === v.seat;
}

/**
 * A seat's turn decision and its think time, from one stream, used by both the runner and the
 * arena so they stay move for move alike. The think time is drawn right after the decision
 * (AC-10), except while the seat holds the bomb: then it is drawn first and the decision scores
 * against the move's planned time, `view.now` plus that think (spec 0011 AC-4). With no bomb on
 * the seat the stream is used exactly as before. Null when the policy passes.
 */
export function planTurn(
  policy: BotPolicy,
  think: (v: PlayerView, rng: RngState) => number,
  v: PlayerView,
  rng: RngState,
): { intent: MoveIntent; thinkMs: number } | null {
  if (holdsBomb(v)) {
    const thinkMs = think(v, rng);
    const intent = policy(v, rng, v.now + thinkMs);
    return intent ? { intent, thinkMs } : null;
  }
  const intent = policy(v, rng);
  return intent ? { intent, thinkMs: think(v, rng) } : null;
}

/**
 * Step 6: how long the bot thinks, drawn right after its decision from the same stream and
 * counted from the same candidate list (AC-10), chains included (spec 0007 AC-18).
 */
export function botThinkMs(
  id: BotId,
  difficulty: Difficulty,
  v: PlayerView,
  rng: RngState,
): number {
  const skill = SKILLS[difficulty];
  const [min, max] = STYLES[botProfile(id).personality].thinkMs;
  const base = min + randInt(rng, max - min + 1);
  const count = candidates(v, skill).length;
  const ms =
    count <= 1
      ? Math.round(base * THINK.singleCandidateFactor)
      : base + THINK.perExtraCandidateMs * Math.min(THINK.maxExtraCandidates, count - 1);
  // Spec 0011 AC-4: the roll is always drawn, so the hurry only caps it.
  return hurries(v, skill) ? Math.min(ms, BOMB.hurryThinkMs) : ms;
}

/**
 * Spec 0011 AC-4: an aware bot (Normal, Hard) holding a burning bomb with `BOMB.lowFuseMs` or
 * less left at its view's now hurries its turn move. Easy never does.
 */
export function hurries(v: PlayerView, skill: Pick<SkillDials, 'awareness'>): boolean {
  if (skill.awareness === 'none' || !holdsBomb(v)) return false;
  const explodesAt = v.bomb?.explodesAt ?? null;
  return explodesAt !== null && explodesAt - v.now <= BOMB.lowFuseMs;
}

/**
 * Step 7: whether an unarmed bot calls BLITZ! late, and how long after the settle that opened
 * its window. One draw on a miss, two on a call (AC-9).
 */
export function lateCallDelay(difficulty: Difficulty, rng: RngState): number | null {
  if (nextFloat(rng) >= SKILLS[difficulty].lateCall) return null;
  return LATE_CALL_MIN_MS + randInt(rng, LATE_CALL_SPAN_MS);
}

/**
 * Spec 0009 AC-8: the slam roll at the settle that opened a window. Null when the bot holds no
 * twin (nothing drawn) or did not notice (one draw). Otherwise the delay after `opensAt`: the
 * base reaction (an integer in `slamReactMs`), times the pace (a float in `slamPace`), rounded
 * and capped below the window's length. Three draws on a notice.
 */
export function slamDelay(
  id: BotId,
  difficulty: Difficulty,
  v: PlayerView,
  rng: RngState,
): number | null {
  if (slamTwin(v) === null) return null;
  const skill = SKILLS[difficulty];
  if (nextFloat(rng) >= skill.slamNotice) return null;
  const [min, max] = skill.slamReactMs;
  const base = min + randInt(rng, max - min + 1);
  const [lo, hi] = STYLES[botProfile(id).personality].slamPace;
  const pace = lo + (hi - lo) * nextFloat(rng);
  return Math.min(v.rules.slamWindowMs - 1, Math.round(base * pace));
}
