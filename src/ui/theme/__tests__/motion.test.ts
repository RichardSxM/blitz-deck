// AC-9: under Reduce Motion every duration is capped at 160 ms and every spring becomes a
// short timing with no overshoot; configs never let Reanimated reduce them a second time.
import { ReduceMotion } from 'react-native-reanimated';

import { createMotion, motion, type DurationName, type SpringName } from '@/ui/theme';

const DURATIONS = Object.keys(motion.duration) as DurationName[];
const SPRINGS = Object.keys(motion.spring) as SpringName[];
const CAP_MS = 160;

describe('createMotion (full motion)', () => {
  const full = createMotion(false);

  it('is not reduced', () => {
    expect(full.reduced).toBe(false);
  });

  it.each(DURATIONS)('uses the %s token duration', (name) => {
    expect(full.timing(name).duration).toBe(motion.duration[name]);
  });

  it.each(SPRINGS)('runs %s as a real spring with its tokens', (name) => {
    const anim = full.spring(name);
    expect(anim.kind).toBe('spring');
    expect(anim.config).toMatchObject(motion.spring[name]);
  });
});

describe('createMotion (Reduce Motion)', () => {
  const reduced = createMotion(true);

  it('is reduced', () => {
    expect(reduced.reduced).toBe(true);
  });

  it.each(DURATIONS)('caps %s at 160 ms', (name) => {
    expect(reduced.timing(name).duration).toBeLessThanOrEqual(CAP_MS);
  });

  it('still moves rather than snapping (no zero durations)', () => {
    for (const name of DURATIONS) expect(reduced.timing(name).duration).toBeGreaterThan(0);
  });

  it.each(SPRINGS)('turns the %s spring into a 160 ms timing with no bounce', (name) => {
    const anim = reduced.spring(name);
    expect(anim.kind).toBe('timing');
    expect(anim.config).toMatchObject({ duration: CAP_MS });
  });
});

describe('ReduceMotion handling', () => {
  it('sets ReduceMotion.Never on every config, since the helper already reduced it', () => {
    for (const m of [createMotion(false), createMotion(true)]) {
      for (const d of DURATIONS) expect(m.timing(d).reduceMotion).toBe(ReduceMotion.Never);
      for (const s of SPRINGS) expect(m.spring(s).config.reduceMotion).toBe(ReduceMotion.Never);
    }
  });
});
