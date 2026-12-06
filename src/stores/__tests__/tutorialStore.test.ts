// Tutorial progress (spec 0013 AC-10): the sanitizer's rules, the writes and the invariants.

import { TUTORIAL_SCRIPT_VERSION } from '@/match/tutorial/constants';

import {
  defaultProgress,
  firstRunDrill,
  PROGRESS_KEY,
  sanitizeProgress,
  tutorialStore,
} from '../tutorialStore';

const V = TUTORIAL_SCRIPT_VERSION;

describe('sanitizeProgress (spec 0013 AC-10)', () => {
  it.each([
    ['nothing', undefined],
    ['null', null],
    ['a string', 'done'],
    ['an unknown status', { status: 'halfway', nextDrill: null, outcome: null, scriptVersion: V }],
    [
      'inProgress with no drill',
      { status: 'inProgress', nextDrill: null, outcome: null, scriptVersion: V },
    ],
    [
      'inProgress with an unknown drill',
      { status: 'inProgress', nextDrill: 'juggling', outcome: null, scriptVersion: V },
    ],
    [
      'inProgress with an outcome',
      { status: 'inProgress', nextDrill: 'slam', outcome: 'finished', scriptVersion: V },
    ],
  ])('gives the default new record for %s', (_name, stored) => {
    expect(sanitizeProgress(stored)).toEqual(defaultProgress);
  });

  it('keeps a valid record', () => {
    const rec = { status: 'inProgress', nextDrill: 'slam', outcome: null, scriptVersion: V };
    expect(sanitizeProgress(rec)).toEqual(rec);
    const done = { status: 'done', nextDrill: null, outcome: 'skipped', scriptVersion: V };
    expect(sanitizeProgress(done)).toEqual(done);
  });

  it('keeps done with a broken outcome, as finished', () => {
    expect(sanitizeProgress({ status: 'done', outcome: 7, scriptVersion: V })).toMatchObject({
      status: 'done',
      outcome: 'finished',
      nextDrill: null,
    });
  });

  it.each([V - 1, V + 1, 'one'])('restarts inProgress at basics for script version %s', (v) => {
    expect(
      sanitizeProgress({
        status: 'inProgress',
        nextDrill: 'bomb',
        outcome: null,
        scriptVersion: v,
      }),
    ).toEqual({ status: 'inProgress', nextDrill: 'basics', outcome: null, scriptVersion: V });
  });

  it('keeps done at any script version', () => {
    expect(
      sanitizeProgress({ status: 'done', nextDrill: null, outcome: 'finished', scriptVersion: 0 }),
    ).toMatchObject({ status: 'done', outcome: 'finished' });
  });
});

describe('tutorialStore writes (spec 0013 AC-10)', () => {
  beforeEach(() => tutorialStore.getState().reset());

  it('reset sets a done record back to new, so the next Play opens the tutorial (dev button)', () => {
    tutorialStore.getState().skip();

    tutorialStore.getState().reset();

    expect(tutorialStore.getState()).toMatchObject({
      status: 'new',
      nextDrill: null,
      outcome: null,
    });
  });

  it('starts, moves on drill by drill, and ends done finished after the bomb', () => {
    const s = () => tutorialStore.getState();
    s().startDrill('basics');
    expect(s()).toMatchObject({ status: 'inProgress', nextDrill: 'basics', outcome: null });
    s().finishDrill('basics');
    expect(s()).toMatchObject({ status: 'inProgress', nextDrill: 'chains' });
    s().startDrill('chains');
    s().finishDrill('chains');
    s().finishDrill('slam');
    s().finishDrill('clock');
    expect(s().nextDrill).toBe('bomb');
    s().finishDrill('bomb');
    expect(s()).toMatchObject({ status: 'done', nextDrill: null, outcome: 'finished' });
  });

  it('skip ends done skipped, and done never goes back', () => {
    const s = () => tutorialStore.getState();
    s().startDrill('slam');
    s().skip();
    expect(s()).toMatchObject({ status: 'done', outcome: 'skipped', nextDrill: null });
    s().startDrill('basics');
    s().finishDrill('basics');
    s().skip();
    expect(s()).toMatchObject({ status: 'done', outcome: 'skipped' });
  });

  it('persists under tutorial.progress', () => {
    tutorialStore.getState().startDrill('clock');
    expect(tutorialStore.persist.getOptions().name).toBe(PROGRESS_KEY);
    expect(PROGRESS_KEY).toBe('tutorial.progress');
  });

  it('resumes a first run at the saved drill, else basics', () => {
    expect(firstRunDrill(defaultProgress)).toBe('basics');
    expect(
      firstRunDrill({ status: 'inProgress', nextDrill: 'clock', outcome: null, scriptVersion: V }),
    ).toBe('clock');
  });
});
