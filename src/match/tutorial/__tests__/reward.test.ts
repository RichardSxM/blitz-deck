// Spec 0015 AC-7, director part: a first run calls `onFirstRunComplete` once, when its last
// drill (the bomb) finishes and before that done card opens. Earlier drills, replays and skips
// never call it.

import { coachStore, initialCoachState } from '@/stores/coachStore';
import { profileStore, resetProfileForTests } from '@/stores/profileStore';

import { DRILLS } from '../drills';
import { bomb } from '../drills/bomb';
import { chains } from '../drills/chains';
import { rewardFirstRun } from '../useTutorial';
import { makeHeadless, playDrill } from './support/headless';

jest.mock('@/services/sentry', () => ({
  addBreadcrumb: jest.fn(),
  reportMatchError: jest.fn(),
}));

describe('tutorial reward hook (spec 0015 AC-7)', () => {
  it('fires once when a first run finishes the last drill, before the done card', () => {
    const h = makeHeadless(DRILLS);
    let panelAtCall: string | null = null;
    const unsub = h.coach.subscribe(() => {
      if (h.firstRunCompletes === 1 && panelAtCall === null) {
        panelAtCall = h.coach.getState().panel;
      }
    });
    playDrill(h, bomb.id, { reactMs: 300 });
    unsub();
    expect(h.coach.getState().panel).toBe('drillDone');
    expect(h.coach.getState().lastDrill).toBe(true);
    expect(h.firstRunCompletes).toBe(1);
    // The first coach write after the call is the done card opening.
    expect(panelAtCall).toBe('drillDone');
    expect(h.progress).toEqual([`start:${bomb.id}`, `finish:${bomb.id}`]);
    // The last card's Next ends the run without firing again.
    h.director.next();
    h.director.next();
    expect(h.ends).toEqual(['finished']);
    expect(h.firstRunCompletes).toBe(1);
  });

  it('does not fire when an earlier drill finishes', () => {
    const h = makeHeadless(DRILLS);
    playDrill(h, chains.id, { reactMs: 300 });
    expect(h.coach.getState().panel).toBe('drillDone');
    expect(h.firstRunCompletes).toBe(0);
  });

  it('does not fire on a replay of the last drill', () => {
    const h = makeHeadless(DRILLS, { mode: 'replay' });
    playDrill(h, bomb.id, { reactMs: 300 });
    expect(h.ends).toEqual(['replayDone']);
    expect(h.firstRunCompletes).toBe(0);
  });

  it('does not fire on a skip', () => {
    const h = makeHeadless(DRILLS);
    h.director.start(bomb.id);
    h.sched.advance(1000);
    h.director.skip();
    h.director.confirmSkip();
    expect(h.ends).toEqual(['skipped']);
    expect(h.firstRunCompletes).toBe(0);
  });
});

describe('rewardFirstRun, the screen wiring (spec 0015 AC-7)', () => {
  beforeEach(() => {
    resetProfileForTests();
    coachStore.setState(initialCoachState, true);
  });

  it('grants 40 XP once, reaching level 2 and Glitch, and keeps the result for the card', () => {
    rewardFirstRun();
    const award = coachStore.getState().tutorialAward;
    expect(award).toMatchObject({
      total: 40,
      xpBefore: 0,
      xpAfter: 40,
      levelBefore: 1,
      levelAfter: 2,
      unlocked: ['character:glitch'],
    });
    const p = profileStore.getState();
    expect(p.xp).toBe(40);
    expect(p.tutorialRewarded).toBe(true);
    expect(p.owned).toContain('character:glitch');
    expect(p.fresh).toEqual(['character:glitch']);
  });

  it('grants nothing a second time', () => {
    rewardFirstRun();
    rewardFirstRun();
    expect(profileStore.getState().xp).toBe(40);
    expect(coachStore.getState().tutorialAward).toBeNull();
  });
});
