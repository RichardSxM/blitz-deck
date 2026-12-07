// Progression words (spec 0015 AC-8, AC-10 to AC-13): every user visible progression string is
// built here from `progressWords`, `lookNames` and `characters`, never from the ids.

import type { CharacterId } from '@/engine';
import {
  progressOf,
  XP_DIFFICULTY,
  xpToReach,
  type UnlockId,
  type XpLine,
} from '@/match/progression';
import type { AwardResult } from '@/stores/profileStore';
import type { Difficulty } from '@/stores/setupStore';
import { difficultyLabel } from '@/ui/difficulty';
import { characters, lookNames, progressWords as W } from '@/ui/theme';

/** Fills `{key}` slots. */
export function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (all, key: string) =>
    key in vars ? String(vars[key]) : all,
  );
}

export type UnlockKind = 'character' | 'cardBack' | 'table';

export function splitUnlock(id: UnlockId): { kind: UnlockKind; key: string } {
  const at = id.indexOf(':');
  return { kind: id.slice(0, at) as UnlockKind, key: id.slice(at + 1) };
}

export function unlockName(id: UnlockId): string {
  const { kind, key } = splitUnlock(id);
  if (kind === 'character') return characters[key as CharacterId].name;
  if (kind === 'cardBack') return lookNames.cardBack[key as keyof typeof lookNames.cardBack];
  return lookNames.table[key as keyof typeof lookNames.table];
}

export function unlockKindName(id: UnlockId): string {
  return W.kinds[splitUnlock(id).kind];
}

export function lineLabel(line: XpLine): string {
  return W.lines[line.key];
}

/**
 * "Normal ×1.25", or null on Easy (no multiplier line, AC-3). The tier comes from the award's
 * own multiplier, so the label always names the difficulty the award was earned on.
 */
export function multiplierLabel(multiplier: number): string | null {
  if (multiplier === 1) return null;
  const tier = (Object.keys(XP_DIFFICULTY) as Difficulty[]).find(
    (d) => XP_DIFFICULTY[d] === multiplier,
  );
  if (tier === undefined) return null;
  return fill(W.multiplier, { difficulty: difficultyLabel(tier), x: multiplier });
}

export function levelLabel(level: number): string {
  return fill(W.level, { l: level });
}

/** "N XP to level L + 1". */
export function toNextLabel(xp: number): string {
  const p = progressOf(xp);
  return fill(W.toNext, { n: p.needed - p.into, l: p.level + 1 });
}

/** "N XP to level L + 1" for `xp` counted inside `level` (a fill can end on the next threshold). */
export function toNextIn(level: number, xp: number): string {
  const left = Math.max(0, xpToReach(level + 1) - xp);
  return fill(W.toNext, { n: left, l: level + 1 });
}

/** The Home badge's label (AC-10). */
export function badgeLabel(xp: number, fresh: boolean): string {
  const p = progressOf(xp);
  const base = fill(W.badge, { l: p.level, n: p.into, m: p.needed });
  return fresh ? `${base}, ${W.badgeFresh}` : base;
}

/** The reveal's one announcement (AC-8): "Plus N XP. Level L." plus "Unlocked X." per item. */
export function awardAnnouncement(award: AwardResult): string {
  const head = fill(W.announce, { n: award.total, l: award.levelAfter });
  const items = award.unlocked.map((id) => fill(W.announceUnlock, { name: unlockName(id) }));
  return [head, ...items].join(' ');
}
