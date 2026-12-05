// Classic rules: matching, single card plays and their effects, penalty stacking,
// drawing and the drawn card decision (AC-4 to AC-7, AC-10).

import { cardOf, isColor, needsColor } from '../cards';
import type { Card, CardId, Color, DrawMove, ErrorCode, KeepMove, PlayMove } from '../types';
import { lightOrPass } from './bomb';
import { isChainShape } from './chains';
import { emit, seatAfter, seatOf, topOf, type Ctx } from './context';
import { endMatch } from './end';
import { handChanged, removeFromHand } from './hands';
import { fillMeter } from './meter';
import { drawCards, takePenalty } from './piles';
import { bounceStack, tickShield } from './powers/shield';
import { openPendingWindow } from './slam';
import { beginTurn, passTurn } from './turns';

/** AC-4: matches `activeColor` or the top card's face, or is a Wild, Wild +4 or Bomb. */
export function matches(card: Card, top: Card, activeColor: Color): boolean {
  if (card.color === null) return true;
  return card.color === activeColor || card.face === top.face;
}

/**
 * AC-6: a Draw 2 answers only a Draw 2 stack; a Wild +4 answers either. Which cards may
 * answer comes from the discard top's face.
 */
export function answersPenalty(card: Card, top: Card): boolean {
  if (card.face === 'wild4') return true;
  return card.face === 'draw2' && top.face === 'draw2';
}

/**
 * Whether one card may be played right now in stage `choose`, ignoring the color choice.
 * Shared by `apply` and `legalPlays`, so hints always agree with the rules (AC-18).
 */
export function singlePlayError(
  card: CardId,
  top: CardId,
  activeColor: Color,
  penalty: { amount: number } | null,
): ErrorCode | null {
  const c = cardOf(card);
  const t = cardOf(top);
  if (!matches(c, t, activeColor)) return 'NO_MATCH';
  if (penalty && !answersPenalty(c, t)) return 'MUST_ANSWER_PENALTY';
  return null;
}

/** Validation in the order the spec fixes (Play validation order and errors). */
function validatePlay(ctx: Ctx, move: PlayMove): ErrorCode | null {
  const s = ctx.state;
  if (move.seat !== s.current) return 'NOT_YOUR_TURN';
  const cards = move.cards;
  if (!Array.isArray(cards) || cards.length === 0) return 'BAD_CHAIN';
  if (new Set(cards).size !== cards.length) return 'DUPLICATE_CARD';
  const hand = seatOf(s, move.seat).hand;
  if (cards.some((id) => !hand.includes(id))) return 'CARD_NOT_IN_HAND';
  // In the drawn card decision any other card is wrong for that reason alone, before
  // matching or color checks (so a bot or the UI gets the code that explains it).
  if (s.turn.stage === 'drawnDecision' && (cards.length !== 1 || cards[0] !== s.turn.drawnCard)) {
    return 'NOT_DRAWN_CARD';
  }
  if (cards.length > 1 && !s.rules.twists.chains) return 'TWIST_DISABLED';
  const first = cardOf(cards[0] as CardId);
  const last = cardOf(cards[cards.length - 1] as CardId);
  const top = cardOf(topOf(s));
  if (!matches(first, top, s.activeColor)) return 'NO_MATCH';
  // Chains (#8, AC-19): a run or a set. Wilds never chain, so a chain's last card never
  // needs a color and the checks below apply to it unchanged.
  if (cards.length > 1 && !isChainShape(cards)) return 'BAD_CHAIN';
  if (needsColor(last)) {
    if (!isColor(move.color)) return 'COLOR_REQUIRED';
  } else if (move.color != null) {
    return 'COLOR_NOT_ALLOWED';
  }
  if (s.penalty && !answersPenalty(first, top)) return 'MUST_ANSWER_PENALTY';
  return null;
}

function addPenalty(ctx: Ctx, amount: number): void {
  const s = ctx.state;
  s.penalty = { amount: (s.penalty?.amount ?? 0) + amount };
}

export function play(ctx: Ctx, move: PlayMove): ErrorCode | null {
  const error = validatePlay(ctx, move);
  if (error) return error;

  const s = ctx.state;
  const seatIndex = move.seat;
  const seat = seatOf(s, seatIndex);
  const answering = s.penalty !== null;

  for (const id of move.cards) {
    removeFromHand(seat.hand, id);
    s.discard.push(id);
  }
  handChanged(s, seatIndex);
  seat.stats.cardsPlayed += move.cards.length;
  if (move.cards.length > 1) seat.stats.chains += 1;
  seat.stats.longestChain = Math.max(seat.stats.longestChain, move.cards.length);
  emit(ctx, { type: 'cardsPlayed', seat: seatIndex, cards: [...move.cards] });
  // Meter (#8, AC-20): a chain adds length − 1 and answering a stack adds 1. The fill
  // follows `cardsPlayed` so the meter animates alongside the flight.
  fillMeter(ctx, seatIndex, move.cards.length - 1 + (answering ? 1 : 0));

  const last = cardOf(topOf(s));
  if (last.color !== null) {
    s.activeColor = last.color;
  } else if (needsColor(last) && isColor(move.color)) {
    s.activeColor = move.color;
    emit(ctx, { type: 'colorChosen', seat: seatIndex, color: move.color });
  }
  // A Bomb keeps the color. It lights or passes the bomb after the turn moves on (below).

  // Action effects, once per card (AC-5), so action sets stack (AC-19): k Skips skip k
  // seats, k Reverses flip k times (each a skip with 2 seats), k Draw 2s add 2k. Skips are
  // capped at `seats − 1`, so a long set gives the player another turn and never skips them.
  let skipped = 0;
  for (const id of move.cards) {
    const face = cardOf(id).face;
    if (face === 'skip') {
      skipped += 1;
    } else if (face === 'reverse') {
      if (s.seats.length === 2) {
        skipped += 1;
      } else {
        s.direction = s.direction === 1 ? -1 : 1;
        emit(ctx, { type: 'directionReversed', direction: s.direction });
      }
    } else if (face === 'draw2') {
      addPenalty(ctx, 2);
    } else if (face === 'wild4') {
      addPenalty(ctx, 4);
    }
  }
  if (answering && s.penalty) seat.stats.stacksPassed += 1;
  skipped = Math.min(skipped, s.seats.length - 1);
  for (let k = 1; k <= skipped; k++) {
    const skippedSeat = seatAfter(s, seatIndex, k);
    emit(ctx, { type: 'turnSkipped', seat: skippedSeat });
    // A skipped turn counts as that seat's turn for its shield (spec 0008 AC-6). A Block
    // leaves a frozen seat frozen (AC-3).
    tickShield(ctx, skippedSeat);
  }
  const next = seatAfter(s, seatIndex, skipped + 1);
  if (s.penalty) {
    emit(ctx, { type: 'penaltyStacked', seat: seatIndex, amount: s.penalty.amount, target: next });
  }

  // BLITZ! (AC-9): the flag only counts when the play leaves exactly 1 card.
  if (seat.hand.length === 1) {
    if (move.blitz === true) {
      seat.calledBlitz = true;
      emit(ctx, { type: 'blitzCalled', seat: seatIndex });
    } else {
      s.blitzWindows.push({ seat: seatIndex, deadline: null });
    }
  }

  // Going out (AC-10): the last card's effect applies, a pending stack is drawn at once. It is
  // never bounced (spec 0008 AC-6): the match is ending and a bounce would change the placings.
  if (seat.hand.length === 0) {
    if (s.penalty) takePenalty(ctx, next);
    endMatch(ctx, 'out');
    return null;
  }

  // Slam-In (#10, AC-22): a slammable top card leaves a window pending until `settle`.
  openPendingWindow(ctx, seatIndex);
  beginTurn(ctx, next);
  // Hot Potato Bomb (#12, spec 0011 AC-1): reads the receiver after `beginTurn`.
  lightOrPass(
    ctx,
    seatIndex,
    move.cards.some((id) => cardOf(id).face === 'bomb'),
  );
  return null;
}

export function draw(ctx: Ctx, move: DrawMove): ErrorCode | null {
  const s = ctx.state;
  if (move.seat !== s.current) return 'NOT_YOUR_TURN';
  if (s.turn.stage === 'drawnDecision') return 'NOT_DRAWN_CARD';

  if (s.penalty) {
    // A shield bounces the stack on, still pending, instead (spec 0008 AC-6).
    if (!bounceStack(ctx, move.seat)) takePenalty(ctx, move.seat);
    passTurn(ctx);
    return null;
  }

  const [card] = drawCards(ctx, move.seat, 1, 'draw');
  if (card !== undefined && singlePlayError(card, topOf(s), s.activeColor, null) === null) {
    s.turn = { stage: 'awaitingSettle', after: 'drawnDecision', drawnCard: card, deadline: null };
    return null;
  }
  passTurn(ctx);
  return null;
}

export function keep(ctx: Ctx, move: KeepMove): ErrorCode | null {
  const s = ctx.state;
  if (move.seat !== s.current) return 'NOT_YOUR_TURN';
  if (s.turn.stage !== 'drawnDecision') return 'NOTHING_TO_KEEP';
  passTurn(ctx);
  return null;
}
