// Spec 0015 AC-8 and AC-9: the XP reveal's timeline (pure), and the block that plays it: lines
// tick in, the bar fills once per level, each "Level N!" plays the level up cue and the success
// haptic, each unlock card plays the unlock cue, one announcement, Reduce Motion's final state,
// and nothing firing after Rematch or Home closes the panel mid reveal.
import { act, render, screen } from '@testing-library/react-native';
import * as Reanimated from 'react-native-reanimated';

import { STARTERS } from '@/match/progression';
import { playCue } from '@/services/audio';
import { haptic } from '@/services/haptics';
import { announce } from '@/services/screenReader';
import { profileStore, resetProfileForTests, type AwardResult } from '@/stores/profileStore';

import { AwardBlock } from '../AwardBlock';
import {
  appendedFinal,
  appendedStart,
  appendSteps,
  barFills,
  bonusSplit,
  finalState,
  REVEAL_MS,
  revealSteps,
} from '../reveal';

jest.mock('@/services/audio', () => ({ playCue: jest.fn() }));
jest.mock('@/services/haptics', () => ({ haptic: jest.fn() }));
jest.mock('@/services/screenReader', () => ({ announce: jest.fn() }));

function award(over: Partial<AwardResult> = {}): AwardResult {
  return {
    lines: [
      { key: 'finished', xp: 40 },
      { key: 'place', xp: 60 },
      { key: 'win', xp: 30 },
      { key: 'chains', xp: 10 },
      { key: 'slams', xp: 10 },
      { key: 'powers', xp: 10 },
    ],
    // Hard: 160 × 1.5 = 240, which lands exactly on level 3 (Glitch, then Circuit).
    multiplier: 1.5,
    total: 240,
    xpBefore: 0,
    xpAfter: 240,
    levelBefore: 1,
    levelAfter: 3,
    unlocked: ['character:glitch', 'cardBack:circuit'],
    ...over,
  };
}

const levelUpCalls = () =>
  jest.mocked(playCue).mock.calls.filter(([id]) => id === 'progress.levelUp').length;
const unlockCalls = () =>
  jest.mocked(playCue).mock.calls.filter(([id]) => id === 'progress.unlock').length;

describe('reveal timeline (pure)', () => {
  it('fills once per level touched, bursting at each threshold', () => {
    expect(barFills(0, 300, 1)).toEqual([
      { level: 1, fromXp: 0, toXp: 40, levelsUp: true },
      { level: 2, fromXp: 40, toXp: 240, levelsUp: true },
      { level: 3, fromXp: 240, toXp: 300, levelsUp: false },
    ]);
    expect(barFills(50, 90, 2)).toEqual([{ level: 2, fromXp: 50, toXp: 90, levelsUp: false }]);
  });

  it('rests empty in the new level when the award lands exactly on a threshold', () => {
    expect(barFills(0, 40, 1)).toEqual([
      { level: 1, fromXp: 0, toXp: 40, levelsUp: true },
      { level: 2, fromXp: 40, toXp: 40, levelsUp: false },
    ]);
  });

  it('orders lines, total, fills with their level ups, then cards', () => {
    const steps = revealSteps(award(), 7);
    expect(steps.map((s) => s.kind)).toEqual([
      ...Array<string>(7).fill('line'),
      'total',
      'fill',
      'levelUp',
      'fill',
      'levelUp',
      'fill',
      'cards',
    ]);
    expect(steps.filter((s) => s.kind === 'levelUp')).toMatchObject([{ level: 2 }, { level: 3 }]);
    expect(steps[0]?.at).toBe(REVEAL_MS.lead);
    const times = steps.map((s) => s.at);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
  });

  it('ends in the same place the Reduce Motion reveal starts', () => {
    expect(finalState(award(), 7)).toMatchObject({
      lines: 7,
      total: true,
      fill: { level: 3, fromXp: 240, toXp: 240, levelsUp: false },
      levelUp: 3,
      cards: true,
    });
  });
});

describe('AwardBlock reveal (AC-8, AC-9)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    resetProfileForTests();
    profileStore.setState({
      xp: 240,
      owned: [...STARTERS, 'character:glitch', 'cardBack:circuit'],
      fresh: ['character:glitch', 'cardBack:circuit'],
    });
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  const advance = (ms: number) =>
    act(async () => {
      jest.advanceTimersByTime(ms);
    });

  it('ticks the lines in, fills level by level, then shows the cards', async () => {
    await render(<AwardBlock award={award()} />);
    expect(screen.queryByTestId('xp-line-finished')).toBeNull();
    expect(screen.queryByTestId('xp-total')).toBeNull();
    expect(screen.getByTestId('result-xp-bar-level')).toHaveTextContent('Level 1');

    await advance(REVEAL_MS.lead);
    expect(screen.getByTestId('xp-line-finished')).toBeTruthy();
    expect(screen.queryByTestId('xp-line-place')).toBeNull();

    // Six lines and the multiplier line, then the total.
    await advance(REVEAL_MS.line * 7);
    expect(screen.getByTestId('xp-line-multiplier')).toBeTruthy();
    expect(screen.getByTestId('xp-total')).toHaveTextContent('+240 XP');
    expect(levelUpCalls()).toBe(0);

    // First fill reaches level 2.
    await advance(REVEAL_MS.total + REVEAL_MS.fill);
    expect(screen.getByTestId('xp-level-up')).toHaveTextContent('Level 2!');
    expect(levelUpCalls()).toBe(1);
    expect(haptic).toHaveBeenCalledWith('success');
    expect(screen.queryByTestId('unlock-card')).toBeNull();

    // Second fill reaches level 3, the bar rests empty in level 3, then the cards.
    await advance(REVEAL_MS.burst + REVEAL_MS.fill);
    expect(screen.getByTestId('xp-level-up')).toHaveTextContent('Level 3!');
    expect(levelUpCalls()).toBe(2);
    await advance(REVEAL_MS.burst + REVEAL_MS.fill);
    expect(screen.getByTestId('result-xp-bar-to-next')).toHaveTextContent('320 XP to level 4');
    expect(screen.getByTestId('unlock-card')).toHaveTextContent(/Glitch/);
    expect(unlockCalls()).toBe(1);
    expect(haptic).toHaveBeenCalledTimes(2);
  });

  it('makes one announcement for the whole award', async () => {
    await render(<AwardBlock award={award()} />);
    await advance(10_000);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith(
      'Plus 240 XP. Level 3. Unlocked Glitch. Unlocked Circuit.',
    );
  });

  it('keeps the screen reader value settled at the new total throughout', async () => {
    await render(<AwardBlock award={award()} />);
    expect(screen.getByTestId('result-xp-bar').props.accessibilityValue).toMatchObject({
      now: 0,
      max: 320,
    });
  });

  it('fires nothing more once the panel closes mid reveal', async () => {
    const view = await render(<AwardBlock award={award()} />);
    await advance(REVEAL_MS.lead + REVEAL_MS.line * 3);
    await view.unmount();
    await advance(10_000);
    expect(levelUpCalls()).toBe(0);
    expect(unlockCalls()).toBe(0);
    expect(haptic).not.toHaveBeenCalled();
  });

  it('opens in its final state under Reduce Motion, cards still one at a time', async () => {
    jest.spyOn(Reanimated, 'useReducedMotion').mockReturnValue(true);
    await render(<AwardBlock award={award()} />);
    expect(screen.getByTestId('xp-line-powers')).toBeTruthy();
    expect(screen.getByTestId('xp-line-multiplier')).toBeTruthy();
    expect(screen.getByTestId('xp-total')).toHaveTextContent('+240 XP');
    expect(screen.getByTestId('xp-level-up')).toHaveTextContent('Level 3!');
    expect(screen.getByTestId('result-xp-bar-level')).toHaveTextContent('Level 3');
    expect(screen.getAllByTestId('unlock-card')).toHaveLength(1);
    // The level up cue and haptic still mark the moment, once.
    expect(levelUpCalls()).toBe(1);
    expect(haptic).toHaveBeenCalledWith('success');
  });
});

describe('the appended bonus (spec 0018 AC-6)', () => {
  /** The match award (40 XP from 0) plus a 40 XP ad bonus, crossing into level 2. */
  const combined: AwardResult = {
    lines: [
      { key: 'finished', xp: 40 },
      { key: 'adBonus', xp: 40 },
    ],
    multiplier: 1,
    total: 80,
    xpBefore: 0,
    xpAfter: 80,
    levelBefore: 1,
    levelAfter: 2,
    unlocked: ['character:glitch'],
  };

  it('reads where the award stood before the bonus', () => {
    expect(bonusSplit(combined)).toEqual({ bonusXp: 40, xpFrom: 40, levelFrom: 2 });
    expect(bonusSplit(award())).toBeNull();
  });

  it('starts with the old award in place and plays only the bonus beats', () => {
    const split = { bonusXp: 40, xpFrom: 20, levelFrom: 1 };
    const crossing = { ...combined, xpAfter: 60 };
    expect(appendedStart(split, 1)).toMatchObject({
      lines: 1,
      bonus: false,
      total: true,
      totalKey: 0,
      fill: { level: 1, fromXp: 20, toXp: 20 },
    });
    const steps = appendSteps(crossing, split);
    expect(steps.map((s) => s.kind)).toEqual([
      'bonus',
      'total',
      ...barFills(20, 60, 1).flatMap((f) => (f.levelsUp ? ['fill', 'levelUp'] : ['fill'])),
      'cards',
    ]);
    expect(steps[0]!.at).toBe(REVEAL_MS.lead);
  });

  it('bursts only for a level the bonus crossed', () => {
    const notCrossed = { bonusXp: 40, xpFrom: 40, levelFrom: 2 };
    expect(appendedFinal(combined, notCrossed, 1).levelUp).toBeNull();
    const crossed = { bonusXp: 40, xpFrom: 20, levelFrom: 1 };
    expect(appendedFinal({ ...combined, xpAfter: 60 }, crossed, 1)).toMatchObject({
      levelUp: 2,
      bonus: true,
      totalKey: 1,
    });
  });
});
