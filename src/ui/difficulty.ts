// The words for each difficulty (spec 0006, AC-3): one source for "Easy, Normal, Hard",
// used by the home chips and the pause overlay's table line.
import type { Difficulty } from '@/stores/setupStore';

export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];

const LABEL: Record<Difficulty, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };

const HINT: Record<Difficulty, string> = {
  easy: 'Rivals slip up and forget to call BLITZ!',
  normal: 'A fair fight. Rivals watch the next player.',
  hard: 'Sharp rivals who track every hand.',
};

/** "Easy", "Normal" or "Hard". */
export function difficultyLabel(difficulty: Difficulty): string {
  return LABEL[difficulty];
}

/** The one line hint under the home Difficulty row. */
export function difficultyHint(difficulty: Difficulty): string {
  return HINT[difficulty];
}
