// Derived profile values (spec 0015 AC-11): the unlock track's rows and the win rate. Pure, so
// the screen only renders them. Nothing here is saved.

import { TRACK_TOP, UNLOCK_TRACK, type UnlockId } from '@/match/progression';
import type { ProfileStats } from '@/stores/profileStore';
import { fill, unlockName } from '@/ui/progress/words';
import { progressWords } from '@/ui/theme';

const P = progressWords.profile;

export type TrackMark = 'got' | 'next' | 'later';

export interface TrackRow {
  level: number;
  mark: TrackMark;
  items: UnlockId[];
  names: string[];
  label: string;
}

/** Levels 1 to 9, each marked got (reached), next (the level after yours) or later. */
export function trackRows(level: number): TrackRow[] {
  return UNLOCK_TRACK.map((items, index) => {
    const at = index + 1;
    const mark: TrackMark = at <= level ? 'got' : at === level + 1 ? 'next' : 'later';
    const names = items.map(unlockName);
    return {
      level: at,
      mark,
      items: [...items],
      names,
      label: fill(P.trackRow, { l: at, mark: P.track[mark], items: names.join(', ') }),
    };
  });
}

/** True once every level on the track is reached ("Everything unlocked"). */
export function trackDone(level: number): boolean {
  return level >= TRACK_TOP;
}

/** Wins ÷ matches as a whole percent (halves round up), or "None yet" at 0 matches. */
export function winRateLabel(stats: Pick<ProfileStats, 'matches' | 'wins'>): string {
  if (stats.matches <= 0) return P.stats.none;
  return fill(P.stats.percent, { n: Math.round((stats.wins / stats.matches) * 100) });
}
