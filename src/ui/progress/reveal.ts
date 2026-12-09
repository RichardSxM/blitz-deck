// The XP reveal's timeline (spec 0015 AC-8, state "Result reveal"): lines → total → bar (one fill
// per level gained, each ending in a burst and "Level N!") → unlock cards. Pure, so the order and
// the beats are tested without rendering. `useAwardReveal` steps it on JS timers (a handful of
// state changes, never per frame); the bar's fill and burst themselves run in worklets.

import { levelOf, xpToReach } from '@/match/progression';
import type { AwardResult } from '@/stores/profileStore';

/** Beat lengths in ms. The panel rises for about `leadMs` before the first line ticks in. */
export const REVEAL_MS = {
  lead: 400,
  line: 160,
  total: 280,
  fill: 650,
  burst: 550,
} as const;

/** One fill of the bar inside one level: from `fromXp` to `toXp`, both in total XP. */
export interface BarFill {
  level: number;
  fromXp: number;
  toXp: number;
  /** True when this fill reaches the next level (it ends in a burst and "Level N!"). */
  levelsUp: boolean;
}

/** The bar's fills from `xpBefore` to `xpAfter`, one per level touched, in order. */
export function barFills(xpBefore: number, xpAfter: number, levelBefore: number): BarFill[] {
  const out: BarFill[] = [];
  let level = levelBefore;
  let from = xpBefore;
  while (from < xpAfter) {
    const top = xpToReach(level + 1);
    if (xpAfter >= top) {
      out.push({ level, fromXp: from, toXp: top, levelsUp: true });
      from = top;
      level += 1;
    } else {
      out.push({ level, fromXp: from, toXp: xpAfter, levelsUp: false });
      from = xpAfter;
    }
  }
  // Landing exactly on a threshold (the tutorial's 40): rest empty in the new level, so the bar
  // never ends full under the old one.
  if (out[out.length - 1]?.levelsUp) out.push(restFill(level, xpAfter));
  return out;
}

export interface RevealState {
  /** How many XP lines (and the multiplier line after them) are showing. */
  lines: number;
  /** Spec 0018 AC-6: the reward ad's `adBonus` line is showing (appended mode only). */
  bonus: boolean;
  total: boolean;
  /** Bumps when the total lands again (the appended bonus), so it pops once more. */
  totalKey: number;
  /** The bar's current fill, or null while it rests at the old total. */
  fill: BarFill | null;
  /** Bumps once per fill so the bar restarts even when two fills look alike. */
  fillKey: number;
  /** The level the last burst reached ("Level N!"), or null before any. */
  levelUp: number | null;
  cards: boolean;
}

export type RevealStep =
  | { at: number; kind: 'line'; count: number }
  | { at: number; kind: 'bonus' }
  | { at: number; kind: 'total' }
  | { at: number; kind: 'fill'; fill: BarFill }
  | { at: number; kind: 'levelUp'; level: number }
  | { at: number; kind: 'cards' };

/** The bar resting at `xp`, with no motion. */
export function restFill(level: number, xp: number): BarFill {
  return { level, fromXp: xp, toXp: xp, levelsUp: false };
}

export function startState(): RevealState {
  return {
    lines: 0,
    bonus: false,
    total: false,
    totalKey: 0,
    fill: null,
    fillKey: 0,
    levelUp: null,
    cards: false,
  };
}

/** Where the reveal ends: also the whole reveal under Reduce Motion (no tick, no fill). */
export function finalState(award: AwardResult, lineCount: number): RevealState {
  return {
    lines: lineCount,
    bonus: true,
    total: true,
    totalKey: 0,
    // The bar at rest on the new total: a fill from the new total to itself.
    fill: restFill(award.levelAfter, award.xpAfter),
    fillKey: 1,
    levelUp: award.levelAfter > award.levelBefore ? award.levelAfter : null,
    cards: true,
  };
}

/** Every beat of the full motion reveal, `at` ms after it starts. */
export function revealSteps(award: AwardResult, lineCount: number): RevealStep[] {
  const steps: RevealStep[] = [];
  let at = REVEAL_MS.lead;
  for (let count = 1; count <= lineCount; count += 1) {
    steps.push({ at, kind: 'line', count });
    at += REVEAL_MS.line;
  }
  steps.push({ at, kind: 'total' });
  at += REVEAL_MS.total;
  for (const fill of barFills(award.xpBefore, award.xpAfter, award.levelBefore)) {
    steps.push({ at, kind: 'fill', fill });
    at += REVEAL_MS.fill;
    if (fill.levelsUp) {
      steps.push({ at, kind: 'levelUp', level: fill.level + 1 });
      at += REVEAL_MS.burst;
    }
  }
  steps.push({ at, kind: 'cards' });
  return steps;
}

export function applyStep(state: RevealState, step: RevealStep): RevealState {
  switch (step.kind) {
    case 'line':
      return { ...state, lines: step.count };
    case 'bonus':
      return { ...state, bonus: true };
    case 'total':
      return { ...state, total: true, totalKey: state.total ? state.totalKey + 1 : state.totalKey };
    case 'fill':
      return { ...state, fill: step.fill, fillKey: state.fillKey + 1 };
    case 'levelUp':
      return { ...state, levelUp: step.level };
    case 'cards':
      return { ...state, cards: true };
  }
}

// ---------------------------------------------------------------------------
// Spec 0018 AC-6: the reward ad's bonus, appended to an award already shown. The old lines stay,
// the `adBonus` line and the new total come in, the bar fills from the old total, and only the
// levels and unlocks the bonus newly crossed burst and show.

/** Where the award stood before the bonus, read from the combined award's last line. */
export interface BonusSplit {
  bonusXp: number;
  xpFrom: number;
  levelFrom: number;
}

export function bonusSplit(award: AwardResult): BonusSplit | null {
  const last = award.lines[award.lines.length - 1];
  if (last?.key !== 'adBonus') return null;
  const xpFrom = award.xpAfter - last.xp;
  return { bonusXp: last.xp, xpFrom, levelFrom: levelOf(xpFrom) };
}

/** The appended reveal's first frame: everything before the bonus already in place. */
export function appendedStart(split: BonusSplit, lineCount: number): RevealState {
  return {
    ...startState(),
    lines: lineCount,
    total: true,
    fill: restFill(split.levelFrom, split.xpFrom),
  };
}

/** The appended reveal's end, also its whole reveal under Reduce Motion. */
export function appendedFinal(
  award: AwardResult,
  split: BonusSplit,
  lineCount: number,
): RevealState {
  return {
    ...finalState(award, lineCount),
    // The bonus total has landed.
    totalKey: 1,
    levelUp: award.levelAfter > split.levelFrom ? award.levelAfter : null,
  };
}

/** The appended beats: the bonus line, the total again, the bar from the old total, the cards. */
export function appendSteps(award: AwardResult, split: BonusSplit): RevealStep[] {
  const steps: RevealStep[] = [];
  let at = REVEAL_MS.lead;
  steps.push({ at, kind: 'bonus' });
  at += REVEAL_MS.line;
  steps.push({ at, kind: 'total' });
  at += REVEAL_MS.total;
  for (const fill of barFills(split.xpFrom, award.xpAfter, split.levelFrom)) {
    steps.push({ at, kind: 'fill', fill });
    at += REVEAL_MS.fill;
    if (fill.levelsUp) {
      steps.push({ at, kind: 'levelUp', level: fill.level + 1 });
      at += REVEAL_MS.burst;
    }
  }
  steps.push({ at, kind: 'cards' });
  return steps;
}
