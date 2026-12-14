// Every twist drill end to end, headless (spec 0013 AC-4, AC-7, AC-16, AC-19): each scene
// reaches its last step from its scripted inputs, each timed scene's fail path restarts it
// identically, the screen reader path of the real speed slam never fails, and all five drills
// fit the time budget.

import { DRILL_IDS } from '../constants';
import { DRILLS } from '../drills';
import { bomb } from '../drills/bomb';
import { chains } from '../drills/chains';
import { clock } from '../drills/clock';
import { slam } from '../drills/slam';
import type { Drill } from '../types';
import type { FilteredEvent } from '../../events';
import { makeHeadless, playDrill } from './support/headless';

/** A reaction late enough that you pass the 8 s bomb inside Nova's think, so it blows on Nova. */
const BOMB_LATE_MS = 8200;

/** Each scene start's opening events (deal to first turn), without times. */
function openings(events: readonly FilteredEvent[]): unknown[] {
  const out: unknown[] = [];
  events.forEach((e, i) => {
    if (e.type !== 'matchCreated') return;
    out.push(events.slice(i, i + 4).map(({ at: _at, ...rest }) => rest));
  });
  return out;
}

/** Idles `stepId` the first time it shows only, so the scene fails once, then passes. */
function idleOnce(stepId: string) {
  let tries = 0;
  return (id: string) => id === stepId && tries++ === 0;
}

const allSteps = (d: Drill) =>
  d.scenes.flatMap((sc, i) => sc.steps.map((s) => `${d.id}/${i}/${s.id}`));

describe('twist drills (spec 0013)', () => {
  it('holds all five drills in order', () => {
    expect(DRILLS.map((d) => d.id)).toEqual([...DRILL_IDS]);
  });

  it.each([chains, slam, clock, bomb])('plays $id to the drill done card', (drill) => {
    const h = makeHeadless(DRILLS);
    playDrill(h, drill.id, { reactMs: 300 });
    expect(h.reports).toEqual([]);
    expect(h.crumbs.filter((c) => c.message === 'script ran out')).toEqual([]);
    expect(h.crumbs.filter((c) => c.message === 'scene retry')).toEqual([]);
    // Watch steps that finish in the same batch as the step before never show.
    expect(allSteps(drill)).toEqual(expect.arrayContaining(h.shownSteps));
    expect(h.coach.getState().panel).toBe('drillDone');
    expect(h.progress).toEqual([`start:${drill.id}`, `finish:${drill.id}`]);
    expect(h.events.some((e) => e.type === 'blitzMissed')).toBe(false);
  });

  it.each([
    [slam, 'real-speed', "Too slow! Let's go again."],
    [clock, 'your-turn', 'Out of time. Try again, a bit quicker.'],
    [bomb, 'pass', 'Boom! Pass it faster next time.'],
  ] as const)(
    '$0.id: a miss shows the fail line, then replays the scene identically',
    (drill, stepId, line) => {
      const h = makeHeadless(DRILLS);
      const seen: string[] = [];
      h.coach.subscribe((c) => {
        if (c.panel === 'fail' && c.line !== null) seen.push(c.line);
      });
      playDrill(h, drill.id, { reactMs: 300, idle: idleOnce(stepId) });
      expect(seen).toEqual([line]);
      expect(h.crumbs.filter((c) => c.message === 'scene retry')).toHaveLength(1);
      // Spec 0017 AC-9: one retry event, with the crumb's drill, scene and mode.
      const retries = h.tracked.filter((e) => e.name === 'tutorial_scene_retried');
      expect(retries).toHaveLength(1);
      expect(retries[0]).toMatchObject({ props: { drill: drill.id, mode: 'first' } });
      expect(h.reports).toEqual([]);
      expect(h.coach.getState().panel).toBe('drillDone');
      // The failed scene started twice, from the same deal, seed and first turn.
      const starts = openings(h.events);
      const failed = starts.slice(-2);
      expect(failed[0]).toEqual(failed[1]);
    },
  );

  it('never fails the real speed slam on a screen reader, however slow you are', () => {
    const h = makeHeadless(DRILLS, { screenReaderOn: true });
    playDrill(h, 'slam', { reactMs: 30_000, maxMs: 1_000_000 });
    expect(h.crumbs.filter((c) => c.message === 'scene retry')).toEqual([]);
    expect(h.match.getState().onHold).toBe(true);
    expect(h.coach.getState().panel).toBe('drillDone');
    expect(h.events.filter((e) => e.type === 'slamWon' && e.seat === 0)).toHaveLength(2);
  });

  it.each([false, true])(
    'finishes both slam scenes with the Slam action alone (AC-16, screen reader %s)',
    (screenReaderOn) => {
      // Every card tap swapped for the accessibility Slam action.
      const bySlam: Drill = {
        ...slam,
        scenes: slam.scenes.map((sc) => ({
          ...sc,
          steps: sc.steps.map((s) => ({
            ...s,
            do: s.do.map((d) => ('tap' in d ? { slam: true as const } : d)),
          })),
        })),
      };
      const drills = DRILLS.map((d) => (d.id === 'slam' ? bySlam : d));
      const h = makeHeadless(drills, { screenReaderOn });
      playDrill(h, 'slam', { reactMs: 300 });
      expect(h.reports).toEqual([]);
      expect(h.crumbs.filter((c) => c.message === 'scene retry')).toEqual([]);
      expect(h.coach.getState().panel).toBe('drillDone');
      expect(h.events.filter((e) => e.type === 'slamWon' && e.seat === 0)).toHaveLength(2);
    },
  );

  it('restarts the bomb scene when a late pass makes it blow on Nova', () => {
    const h = makeHeadless(DRILLS);
    const seen: string[] = [];
    h.coach.subscribe((c) => {
      if (c.panel === 'fail' && c.line !== null) seen.push(c.line);
    });
    // Pass in the fuse's last moments, so Nova still holds it at zero.
    playDrill(h, 'bomb', { reactMs: BOMB_LATE_MS, maxMs: 30_000 });
    expect(h.events.some((e) => e.type === 'bombExploded' && e.holder === 1)).toBe(true);
    expect(seen[0]).toBe('Boom! Pass it faster next time.');
    expect(h.crumbs.filter((c) => c.message === 'scene retry').length).toBeGreaterThan(0);
    expect(h.reports).toEqual([]);
  });

  it('fits all five drills in 160 s of nominal time (AC-19)', () => {
    let total = 0;
    const per: Record<string, number> = {};
    for (const drill of DRILLS) {
      const h = makeHeadless(DRILLS);
      const t0 = h.sched.now;
      playDrill(h, drill.id, { reactMs: 0 });
      const steps = drill.scenes.flatMap((sc) => sc.steps);
      const lines = steps.filter((s) => s.line !== null).length;
      const inputs = steps.flatMap((s) => s.do).filter((d) => !('after' in d)).length;
      per[drill.id] = h.sched.now - t0 + lines * 2500 + inputs * 1500;
      total += per[drill.id] ?? 0;
    }
    expect(Object.keys(per)).toEqual([...DRILL_IDS]);
    expect(total).toBeLessThanOrEqual(160_000);
  });
});
