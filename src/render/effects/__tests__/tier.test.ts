// AC-10: the tier drops to low after 3 consecutive bad 120 frame windows, never after 1,
// and backgrounding gaps are ignored.
import * as Sentry from '@sentry/react-native';

import { jank } from '@/ui/theme';

import { effectsFor } from '../effects';
import { createJankState, downgradeTier, effectsTier, stepJank, type JankEvent } from '../tier';

const SMOOTH = 1000 / 60;
const STUTTER = 40; // covers 2 frames, both janky

/** Feeds gaps and applies downgrades the way JankMonitor does. */
function run(gaps: number[]) {
  const state = createJankState();
  const events: JankEvent[] = [];
  for (const dt of gaps) {
    const event = stepJank(state, dt);
    if (event !== 'none') events.push(event);
    if (event === 'downgrade') {
      downgradeTier({ badWindows: state.badStreak, lastJankPct: state.lastJankPct });
    }
  }
  return { state, events };
}

/** One 120 frame window with `badShare` of its frames janky. */
function window(badShare: number): number[] {
  const stutters = Math.round((jank.window * badShare) / 2);
  return [
    ...Array<number>(stutters).fill(STUTTER),
    ...Array<number>(jank.window - stutters * 2).fill(SMOOTH),
  ];
}

beforeEach(() => {
  effectsTier.reset();
  jest.clearAllMocks();
});

describe('stepJank', () => {
  it('counts dropped frames and the late frame itself', () => {
    const s = createJankState();
    stepJank(s, SMOOTH);
    stepJank(s, 21); // one frame, over 20.67 ms
    stepJank(s, 50); // three frames: two dropped, plus the late one
    expect(s.frames).toBe(5);
    expect(s.janky).toBe(4);
  });

  it('ignores a single 2 second gap (backgrounding)', () => {
    const { state, events } = run([2000]);
    expect(state.totalFrames).toBe(0);
    expect(events).toEqual([]);
  });
});

describe('tier downgrade', () => {
  it('drops to low after 3 consecutive bad windows, with one breadcrumb', () => {
    const { events } = run([...window(0.3), ...window(0.3), ...window(0.3), ...window(0.3)]);
    expect(events.filter((e) => e === 'downgrade')).toHaveLength(1);
    expect(effectsTier.get()).toBe('low');
    expect(Sentry.addBreadcrumb).toHaveBeenCalledTimes(1);
  });

  it('stays high after 1 bad window', () => {
    run([...window(0.3), ...window(0), ...window(0)]);
    expect(effectsTier.get()).toBe('high');
    expect(Sentry.addBreadcrumb).not.toHaveBeenCalled();
  });

  it('needs the bad windows to be consecutive', () => {
    run([...window(0.3), ...window(0.3), ...window(0), ...window(0.3), ...window(0.3)]);
    expect(effectsTier.get()).toBe('high');
  });
});

describe('effectsFor', () => {
  it('uses the tier budgets', () => {
    expect(effectsFor('high', false)).toMatchObject({ particleBudget: 300, gridShimmer: true });
    expect(effectsFor('low', false)).toMatchObject({ particleBudget: 120, screenShake: false });
  });

  it('zeroes everything under Reduce Motion', () => {
    expect(effectsFor('high', true)).toEqual({
      particleBudget: 0,
      gridShimmer: false,
      screenShake: false,
      tier: 'high',
    });
  });
});
