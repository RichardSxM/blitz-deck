/**
 * Where the bomb token sits on the table, and its flight (spec 0011 AC-10, AC-14).
 *
 * Chips are as wide as their content, so each chip that holds the token records its measured size
 * here (`chipSizes`), and `bombSpot` turns a seat into the token's center in design units with the
 * same box math the layout test checks (`rivalChipBox` or `yourChipBox`, then `bombTokenBox`). A
 * seat not measured yet uses a typical chip. The token's flight and the blast both aim here.
 *
 * `bombFlight` names the chip a token is flying to: that chip keeps its own token hidden until the
 * flight lands, then pops it in. These are session UI flags; no frame reads them.
 */
import type { EventBatch } from '@/match/events';
import { createStore, useStore, type Store } from '@/ui/theme';

import { bombTokenBox, PILES, rivalChipBox, SEAT_CHIP, yourChipBox, type Point } from './layout';

export interface ChipSize {
  w: number;
  h: number;
}

/** A typical chip, until a seat's real chip has been measured. */
const TYPICAL: Record<'rival' | 'you', ChipSize> = {
  rival: { w: SEAT_CHIP.width - 20, h: SEAT_CHIP.halfHeight * 2 },
  you: { w: 116, h: SEAT_CHIP.halfHeight * 2 },
};

/** Measured chip sizes by seat, in design units. */
export const chipSizes = createStore<Readonly<Record<number, ChipSize>>>({});

/** Records a seat's chip size (in design units). Only a real change writes. */
export function recordChipSize(seat: number, size: ChipSize): void {
  const prev = chipSizes.get()[seat];
  if (prev && Math.abs(prev.w - size.w) < 0.5 && Math.abs(prev.h - size.h) < 0.5) return;
  chipSizes.set({ ...chipSizes.get(), [seat]: size });
}

/** The token's center over `seat`'s chip, in design units. */
export function bombSpot(seats: number, seat: number): Point {
  const size = chipSizes.get()[seat] ?? (seat === 0 ? TYPICAL.you : TYPICAL.rival);
  const chip = seat === 0 ? yourChipBox(size.w, size.h) : rivalChipBox(seats, seat, size.w, size.h);
  const box = bombTokenBox(chip);
  return { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
}

/** Where a light's flight starts: the discard, where the Bomb card just landed. */
export const LIGHT_FROM: Point = PILES.discard;

export type BombMoment =
  | { kind: 'lit'; delayMs: number; to: number }
  | { kind: 'passed'; delayMs: number; from: number; to: number }
  | { kind: 'blast'; delayMs: number; holder: number };

/** The bomb moments in one batch, in event order, each at its event's offset. */
export function bombMoments(batch: Pick<EventBatch, 'events' | 'durations'>): BombMoment[] {
  const out: BombMoment[] = [];
  let offset = 0;
  batch.events.forEach((event, i) => {
    if (event.type === 'bombLit') out.push({ kind: 'lit', delayMs: offset, to: event.holder });
    else if (event.type === 'bombPassed') {
      out.push({ kind: 'passed', delayMs: offset, from: event.from, to: event.to });
    } else if (event.type === 'bombExploded') {
      out.push({ kind: 'blast', delayMs: offset, holder: event.holder });
    }
    offset += batch.durations[i] ?? 0;
  });
  return out;
}

/** The token flying to `seat`, or null. `key` tells one flight from the next. */
export interface BombFlightState {
  seat: number;
  key: number;
}

export const bombFlight: Store<BombFlightState | null> = createStore<BombFlightState | null>(null);

/** True while a token is flying to `seat` (its chip keeps its own token hidden). */
export function useFlyingTo(seat: number): boolean {
  return useStore(bombFlight)?.seat === seat;
}
