// The Basics drill end to end, headless (spec 0013 AC-4, AC-5, AC-6, AC-12): every step shows
// and completes from its scripted input, the drill ends on the done card, and the gate blocks
// what the step does not allow.

import { basics } from '../drills/basics';
import { makeHeadless, playDrill, perform } from './support/headless';

describe('basics drill (spec 0013)', () => {
  it('plays every step to the drill done card', () => {
    const h = makeHeadless([basics]);
    playDrill(h, 'basics', { reactMs: 300 });
    expect(h.reports).toEqual([]);
    expect(h.crumbs.filter((c) => c.message === 'script ran out')).toEqual([]);
    expect(h.shownSteps).toEqual(basics.scenes[0]?.steps.map((s) => `basics/0/${s.id}`));
    expect(h.coach.getState()).toMatchObject({ panel: 'drillDone', lastDrill: true });
    expect(h.progress).toEqual(['start:basics', 'finish:basics']);
    expect(h.match.getState().status).toBe('over');
    expect(h.match.getState().result?.youWon).toBe(true);
  });

  it.each(['a', 'b', 'c', 'd'] as const)('finishes whichever color you pick (%s)', (color) => {
    const steps = basics.scenes[0]?.steps.map((s) =>
      s.id === 'wild' ? { ...s, do: s.do.map((d) => ('color' in d ? { color } : d)) } : s,
    );
    const drill = { ...basics, scenes: [{ ...basics.scenes[0]!, steps: steps! }] };
    const h = makeHeadless([drill]);
    playDrill(h, 'basics', { reactMs: 300 });
    expect(h.reports).toEqual([]);
    expect(h.coach.getState().panel).toBe('drillDone');
  });

  it('never misses a BLITZ! or takes a penalty, even waiting 30 s at every step', () => {
    const h = makeHeadless([basics]);
    playDrill(h, 'basics', { reactMs: 30_000, maxMs: 1_000_000 });
    expect(h.events.some((e) => e.type === 'blitzMissed')).toBe(false);
    expect(h.events.some((e) => e.type === 'cardDrawn' && e.reason !== 'draw')).toBe(false);
  });

  it('nothing moves on while you wait at any step (no hidden timers)', () => {
    const h = makeHeadless([basics]);
    playDrill(h, 'basics', { reactMs: 30_000, maxMs: 1_000_000 });
    expect(h.reports).toEqual([]);
    expect(h.shownSteps).toEqual(basics.scenes[0]?.steps.map((s) => `basics/0/${s.id}`));
    expect(h.coach.getState().panel).toBe('drillDone');
    expect(h.match.getState().view?.seats[0]?.handCount).toBe(0);
  });

  it('blocks an input the step does not allow, with a nudge and no move', () => {
    const h = makeHeadless([basics]);
    h.director.start('basics');
    while (h.coach.getState().stepId !== 'intro') h.sched.advance(10);
    perform(h, { next: true });
    while (h.coach.getState().stepId !== 'color') h.sched.advance(10);
    const hand = h.match.getState().view?.hand;
    // The Wild is playable too, but this step only allows the color match.
    const wild = basics.scenes[0]?.setup.deal.hands[0]?.[1] as number;
    perform(h, { tap: wild });
    expect(h.match.getState().view?.hand).toEqual(hand);
    expect(h.coach.getState().nudge).toBe('Not that one. Try the glowing one.');
    perform(h, { draw: true });
    expect(h.match.getState().view?.hand).toEqual(hand);
    expect(h.coach.getState().nudgeKey).toBe(2);
  });

  it('ignores inputs before the intro is dismissed', () => {
    const h = makeHeadless([basics]);
    h.director.start('basics');
    while (h.coach.getState().stepId !== 'intro') h.sched.advance(10);
    const a7 = basics.scenes[0]?.setup.deal.hands[0]?.[0] as number;
    perform(h, { tap: a7 });
    expect(h.match.getState().view?.hand).toContain(a7);
  });

  it('ends once for a double tap on the last drill done card', () => {
    const h = makeHeadless([basics]);
    playDrill(h, 'basics', { reactMs: 300 });
    expect(h.coach.getState()).toMatchObject({ panel: 'drillDone', lastDrill: true });

    h.director.next();
    h.director.next();
    h.director.leave();

    expect(h.ends).toEqual(['finished']);
  });

  it('a replay never writes progress and ends back at the list', () => {
    const h = makeHeadless([basics], { mode: 'replay' });
    playDrill(h, 'basics', { reactMs: 300 });
    expect(h.progress).toEqual([]);
    expect(h.ends).toEqual(['replayDone']);
  });

  it('skip holds, and confirming ends skipped', () => {
    const h = makeHeadless([basics]);
    h.director.start('basics');
    h.sched.advance(2000);
    h.director.skip();
    expect(h.coach.getState().panel).toBe('skipConfirm');
    expect(h.match.getState().onHold).toBe(true);
    h.director.cancelSkip();
    expect(h.coach.getState().panel).toBe('none');
    expect(h.match.getState().onHold).toBe(false);
    h.director.skip();
    h.director.confirmSkip();
    expect(h.progress).toEqual(['start:basics', 'skip']);
    expect(h.ends).toEqual(['skipped']);
  });

  it('leave ends left with a breadcrumb, and keeps the saved drill', () => {
    const h = makeHeadless([basics]);
    h.director.start('basics');
    h.sched.advance(2000);
    h.director.leave();
    expect(h.ends).toEqual(['left']);
    expect(h.progress).toEqual(['start:basics']);
    expect(h.crumbs.map((c) => c.message)).toContain('leave');
  });

  it('Skip this drill after an error ends the drill as if finished', () => {
    const h = makeHeadless([basics]);
    h.director.start('basics');
    h.sched.advance(2000);
    h.director.skipDrill();
    expect(h.progress).toEqual(['start:basics', 'finish:basics']);
    expect(h.crumbs.at(-1)?.data).toMatchObject({ drill: 'basics', mode: 'first' });
  });
});

describe('tutorial funnel events (spec 0017 AC-9)', () => {
  const names = (h: ReturnType<typeof makeHeadless>) => h.tracked.map((e) => e.name);

  it('a finished drill sends started then finished, with the crumb data', () => {
    const h = makeHeadless([basics]);
    playDrill(h, 'basics', { reactMs: 300 });
    expect(names(h)).toEqual(['tutorial_drill_started', 'tutorial_drill_finished']);
    for (const e of h.tracked) {
      expect(e).toMatchObject({ props: { drill: 'basics', scene: 0, mode: 'first' } });
    }
  });

  it('skip sends tutorial_skipped, leave sends tutorial_left', () => {
    const skipped = makeHeadless([basics]);
    skipped.director.start('basics');
    skipped.sched.advance(2000);
    skipped.director.skip();
    skipped.director.confirmSkip();
    expect(names(skipped)).toEqual(['tutorial_drill_started', 'tutorial_skipped']);

    const left = makeHeadless([basics]);
    left.director.start('basics');
    left.sched.advance(2000);
    left.director.leave();
    expect(names(left)).toEqual(['tutorial_drill_started', 'tutorial_left']);
  });

  it('a replay carries mode replay', () => {
    const h = makeHeadless([basics], { mode: 'replay' });
    playDrill(h, 'basics', { reactMs: 300 });
    expect(h.tracked.map((e) => ('props' in e ? e.props : null))).toEqual([
      { drill: 'basics', scene: 0, mode: 'replay' },
      { drill: 'basics', scene: 0, mode: 'replay' },
    ]);
  });

  it('the scene runners send no match events', () => {
    const h = makeHeadless([basics]);
    playDrill(h, 'basics', { reactMs: 300 });
    expect(names(h).some((n) => n.startsWith('match_'))).toBe(false);
  });
});
