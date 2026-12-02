// The rivals' policy (spec 0005, Decision procedure and RNG order). Each bot lists its legal
// candidates from its own view, scores them with its personality's style weights plus the
// awareness terms its difficulty allows, and plays the best one, unless a seeded slip makes
// it pick a random legal one. Pure: only the engine, only `view(state, seat)`, only the
// seeded stream it is handed, consumed in the documented order.

import { cardOf, COLORS, legalPlays, nextFloat, randInt } from '../engine';
import type {
  Card,
  CardId,
  Color,
  MoveIntent,
  PlayerView,
  PlayMove,
  Policy,
  RngState,
  Seat,
} from '../engine';
import { mostHeldColor } from './hand';
import { botProfile } from './roster';
import { AWARENESS, LATE_CALL_MIN_MS, LATE_CALL_SPAN_MS, SKILLS, STYLES, THINK } from './tuning';
import type { BotId, Difficulty, Personality, SkillDials, StyleWeights } from './types';

export type Candidate = { kind: 'play'; card: CardId } | { kind: 'draw' } | { kind: 'keep' };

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

/**
 * Each playable card in hand order, then `draw` if allowed, then `keep` if allowed. In a drawn
 * decision: `[play drawn, keep]`, or `[keep]` alone. Empty when the seat owes no decision.
 */
export function candidates(v: PlayerView): Candidate[] {
  if (!ownDecision(v)) return [];
  if (v.turn.stage === 'drawnDecision') {
    return v.drawnCard === null
      ? [{ kind: 'keep' }]
      : [{ kind: 'play', card: v.drawnCard }, { kind: 'keep' }];
  }
  const legal = legalPlays(v);
  const list: Candidate[] = legal.playable.map((card) => ({ kind: 'play', card }));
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

function scorePlay(v: PlayerView, id: CardId, sc: Scorer, count: number): number {
  const { style, skill } = sc;
  const card = cardOf(id);
  const rest = v.hand.filter((c) => c !== id);
  let score = 0;

  if (isAttack(card)) score += style.attack;
  else if (isNumber(card)) score += style.number;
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

  if (skill.awareness === 'none') return score;
  const n = v.seats.length;
  const hitCount = handCountOf(v, seatFrom(v, 1));
  const face = card.face;
  const actsAsSkip = face === 'skip' || (face === 'reverse' && n === 2);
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
  if (face === 'reverse' && n > 2) {
    // A Flip hands the turn to the previous seat and turns it away from the next one.
    if (handCountOf(v, seatFrom(v, -1)) <= AWARENESS.lowHand) score += AWARENESS.redirectToLow;
    if (hitCount <= AWARENESS.lowHand) score += AWARENESS.redirectAwayFromLow;
  }
  if (v.hand.length <= AWARENESS.endgameHand && isAnyWild(card) && count > 1) {
    score += AWARENESS.endgameWild;
  }
  const rivalLow = v.seats.some((s, seat) => seat !== v.seat && s.handCount <= AWARENESS.lowHand);
  if (rivalLow) score += card.points / AWARENESS.shedPointsDivisor;
  return score;
}

function scoreOne(v: PlayerView, c: Candidate, sc: Scorer, count: number): number {
  if (c.kind === 'play') return scorePlay(v, c.card, sc, count);
  if (c.kind === 'draw') return v.penalty ? -v.penalty.amount : sc.style.draw;
  return 0;
}

function scorerFor(id: BotId, difficulty: Difficulty): Scorer {
  const personality = botProfile(id).personality;
  return { personality, style: STYLES[personality], skill: SKILLS[difficulty] };
}

/** The style score of each candidate, in candidate order, without noise (for tests and tuning). */
export function scoreCandidates(id: BotId, difficulty: Difficulty, v: PlayerView): number[] {
  const sc = scorerFor(id, difficulty);
  const list = candidates(v);
  return list.map((c) => scoreOne(v, c, sc, list.length));
}

// ---------------------------------------------------------------------------
// The decision, in the fixed RNG order

function decide(v: PlayerView, list: Candidate[], sc: Scorer, rng: RngState): Candidate {
  // Step 0: one candidate, no draws at all.
  if (list.length === 1) return list[0] as Candidate;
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
    let score = scoreOne(v, c, sc, list.length);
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
  const intent: Omit<PlayMove, 'at'> = { type: 'play', seat: v.seat, cards: [c.card] };
  // Step 4: the Wild color.
  if (isAnyWild(cardOf(c.card))) {
    const rest = v.hand.filter((id) => id !== c.card);
    const held = sc.style.wildColor === 'mostHeld' ? mostHeldColor(rest) : null;
    intent.color = held ?? (COLORS[randInt(rng, COLORS.length)] as Color);
  }
  // Step 5: BLITZ! on a play from a 2 card hand.
  if (v.hand.length === 2) intent.blitz = nextFloat(rng) >= sc.skill.blitzMiss;
  return intent;
}

/**
 * A rival's engine `Policy`. On its own turn (`choose` or `drawnDecision`) it always returns a
 * legal move; otherwise null. It never sends `callBlitz`: late calls are the runner's, through
 * `lateCallDelay` (AC-9).
 */
export function makeBotPolicy(id: BotId, difficulty: Difficulty): Policy {
  return policyWithSkill(id, SKILLS[difficulty]);
}

/** `makeBotPolicy` with explicit skill dials, for tests and tuning sweeps. */
export function policyWithSkill(id: BotId, skill: SkillDials): Policy {
  const personality = botProfile(id).personality;
  const sc: Scorer = { personality, style: STYLES[personality], skill };
  return (v, rng) => {
    const list = candidates(v);
    if (list.length === 0) return null;
    return toIntent(v, decide(v, list, sc, rng), sc, rng);
  };
}

/**
 * Step 6: how long the bot thinks, drawn right after its decision from the same stream and
 * counted from the same candidate list (AC-10).
 */
export function botThinkMs(id: BotId, v: PlayerView, rng: RngState): number {
  const [min, max] = STYLES[botProfile(id).personality].thinkMs;
  const base = min + randInt(rng, max - min + 1);
  const count = candidates(v).length;
  if (count <= 1) return Math.round(base * THINK.singleCandidateFactor);
  return base + THINK.perExtraCandidateMs * Math.min(THINK.maxExtraCandidates, count - 1);
}

/**
 * Step 7: whether an unarmed bot calls BLITZ! late, and how long after the settle that opened
 * its window. One draw on a miss, two on a call (AC-9).
 */
export function lateCallDelay(difficulty: Difficulty, rng: RngState): number | null {
  if (nextFloat(rng) >= SKILLS[difficulty].lateCall) return null;
  return LATE_CALL_MIN_MS + randInt(rng, LATE_CALL_SPAN_MS);
}
