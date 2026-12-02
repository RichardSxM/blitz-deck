// Drawing and the empty pile safety net (AC-8).

import { shuffle } from '../rng';
import type { CardId, DrawReason, Seat } from '../types';
import { emit, seatOf, type Ctx } from './context';
import { handChanged } from './hands';

/**
 * Takes the top card of the draw pile. An empty pile is first rebuilt from the discard
 * pile minus its top, with the seeded RNG. Returns null when there is truly nothing to draw.
 */
function takeTop(ctx: Ctx): CardId | null {
  const s = ctx.state;
  if (s.drawPile.length === 0) {
    if (s.discard.length <= 1) return null;
    const top = s.discard.pop() as CardId;
    const rebuilt = s.discard;
    s.discard = [top];
    s.drawPile = shuffle(s.rng, rebuilt);
    emit(ctx, { type: 'pileReshuffled', count: rebuilt.length });
  }
  return s.drawPile.pop() ?? null;
}

/**
 * Draws up to `count` cards into a seat's hand, card by card. If the piles run out it takes
 * what exists and emits `drawSkipped` for the rest. Returns the ids drawn.
 */
export function drawCards(ctx: Ctx, seat: Seat, count: number, reason: DrawReason): CardId[] {
  const hand = seatOf(ctx.state, seat).hand;
  const drawn: CardId[] = [];
  for (let i = 0; i < count; i++) {
    const card = takeTop(ctx);
    if (card === null) {
      emit(ctx, { type: 'drawSkipped', seat, missing: count - drawn.length });
      break;
    }
    hand.push(card);
    drawn.push(card);
    emit(ctx, { type: 'cardDrawn', seat, card, reason });
  }
  if (drawn.length > 0) handChanged(ctx.state, seat);
  return drawn;
}

/** Takes the whole pending penalty (AC-6) and clears it. */
export function takePenalty(ctx: Ctx, seat: Seat): void {
  const s = ctx.state;
  if (!s.penalty) return;
  const amount = s.penalty.amount;
  s.penalty = null;
  const drawn = drawCards(ctx, seat, amount, 'penalty');
  emit(ctx, { type: 'penaltyTaken', seat, amount, drawn: drawn.length });
}
