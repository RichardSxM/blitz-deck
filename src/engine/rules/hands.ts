import type { CardId, MatchState, Seat } from '../types';
import { seatOf } from './context';

/**
 * Call whenever a seat's hand changes size. It clears `calledBlitz` and cancels the seat's
 * BLITZ! window (AC-9: any draw, penalty, blast or power cancels it). A play that leaves
 * 1 card opens a fresh window after this.
 */
export function handChanged(state: MatchState, seat: Seat): void {
  seatOf(state, seat).calledBlitz = false;
  if (state.blitzWindows.some((w) => w.seat === seat)) {
    state.blitzWindows = state.blitzWindows.filter((w) => w.seat !== seat);
  }
}

export function removeFromHand(hand: CardId[], card: CardId): void {
  const i = hand.indexOf(card);
  if (i < 0) throw new Error(`Engine bug: card ${card} is not in the hand`);
  hand.splice(i, 1);
}
