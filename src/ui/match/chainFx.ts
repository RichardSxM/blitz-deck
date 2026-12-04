/**
 * Chain feedback rules (spec 0007, AC-14): which tier a play is, when its feedback starts, its
 * words, tint, scale and particle count. Pure, so `Callouts`, `ChainFeedback` and the tests
 * agree. Also the per seat meter glow trigger the 2 card tier (and up) fires.
 */
import { cardsPlayedMs } from '@/match/budget';
import type { EventBatch } from '@/match/events';
import { chain, color, createStore, names } from '@/ui/theme';

/** 0: 2 cards, 1: 3 cards, 2: 4 or more. */
export type ChainTier = 0 | 1 | 2;

export function chainTier(cards: number): ChainTier | null {
  if (cards < 2) return null;
  if (cards === 2) return 0;
  if (cards === 3) return 1;
  return 2;
}

export interface ChainHit {
  seat: number;
  cards: number;
  tier: ChainTier;
  /** Ms after the batch starts: the moment the chain's last card leaves, so it lands on it. */
  delayMs: number;
}

/**
 * How far into a `cardsPlayed` of `cards` its last card leaves, given the event's (possibly
 * compressed) duration. Compression scales the stagger with everything else (AC-10), so the
 * feedback stays inside the flight budget and never adds settle time.
 */
export function lastCardLeadMs(cards: number, durationMs: number): number {
  const raw = cardsPlayedMs(cards);
  if (raw <= 0) return 0;
  return (durationMs * chain.stagger * Math.max(0, cards - 1)) / raw;
}

/** Every chain play in a batch, in event order. */
export function chainHitsFor(batch: Pick<EventBatch, 'events' | 'durations'>): ChainHit[] {
  const out: ChainHit[] = [];
  let offset = 0;
  batch.events.forEach((event, i) => {
    const duration = batch.durations[i] ?? 0;
    if (event.type === 'cardsPlayed') {
      const n = event.cards.length;
      const tier = chainTier(n);
      if (tier !== null) {
        out.push({
          seat: event.seat,
          cards: n,
          tier,
          delayMs: offset + lastCardLeadMs(n, duration),
        });
      }
    }
    offset += duration;
  });
  return out;
}

export function comboText(cards: number): string {
  const template = chainTier(cards) === 2 ? names.blitzChain : names.combo;
  return template.replace('{n}', String(cards));
}

/** Tint escalates with the tier (Cyan, Amber, then BLITZ! Magenta); size and words do too. */
export function comboTint(tier: ChainTier): string {
  if (tier === 0) return color.card.b.base;
  if (tier === 1) return color.card.d.base;
  return color.card.a.base;
}

/** Your callouts at the tier's scale, an opponent's at `opponentScale` of it. */
export function comboScale(tier: ChainTier, seat: number): number {
  return chain.calloutScale[tier] * (seat === 0 ? 1 : chain.opponentScale);
}

/**
 * Particles for a chain: the tier's share of the win burst's count (`burstMax`, already capped
 * by the effects tier), and `opponentScale` of that for an opponent. 0 under Reduce Motion,
 * because its budget is 0.
 */
export function chainParticles(tier: ChainTier, seat: number, burstMax: number): number {
  const share = chain.particleShare[tier] * (seat === 0 ? 1 : chain.opponentScale);
  return Math.floor(Math.max(0, burstMax) * share);
}

/**
 * The meter glow trigger: one counter per seat, bumped when a chain lands. `BlitzMeter` and a
 * rival chip's pips play one beat of their full pulse each time their counter changes.
 */
export const meterGlow = createStore<readonly number[]>([]);

export function bumpMeterGlow(seat: number): void {
  const next = [...meterGlow.get()];
  next[seat] = (next[seat] ?? 0) + 1;
  meterGlow.set(next);
}
