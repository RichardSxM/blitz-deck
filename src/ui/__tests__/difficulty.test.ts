// The difficulty words (spec 0006, AC-3): one source for the chip labels, the home hint and the
// pause overlay's table line.
import { DIFFICULTIES, difficultyHint, difficultyLabel } from '@/ui/difficulty';

describe('difficulty words', () => {
  it('lists the levels easiest first, as the chips show them', () => {
    expect(DIFFICULTIES).toEqual(['easy', 'normal', 'hard']);
  });

  it.each([
    ['easy', 'Easy'],
    ['normal', 'Normal'],
    ['hard', 'Hard'],
  ] as const)('labels %p as %p (covers: AC-2, AC-3)', (difficulty, label) => {
    expect(difficultyLabel(difficulty)).toBe(label);
  });

  it.each([
    ['easy', 'Rivals slip up and forget to call BLITZ!'],
    ['normal', 'A fair fight. Rivals watch the next player.'],
    ['hard', 'Sharp rivals who track every hand.'],
  ] as const)('gives %p the hint the spec names (covers: AC-3)', (difficulty, hint) => {
    expect(difficultyHint(difficulty)).toBe(hint);
  });

  it('gives every level its own hint, so changing level always changes the line (covers: AC-3)', () => {
    const hints = DIFFICULTIES.map(difficultyHint);

    expect(new Set(hints).size).toBe(DIFFICULTIES.length);
  });
});
