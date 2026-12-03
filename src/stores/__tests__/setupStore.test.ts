// Spec 0006, AC-2 and AC-5 (and spec 0007, AC-4): the setup store starts at Blitz, Rivals 3
// and Normal, the setters change one field each, and a reset brings the defaults back.
import { initialSetupState, setupStore } from '../setupStore';

beforeEach(() => setupStore.setState(initialSetupState));

describe('setupStore', () => {
  it('starts at Blitz, 3 rivals and Normal', () => {
    const { mode, rivals, difficulty } = setupStore.getState();
    expect(mode).toBe('blitz');
    expect(rivals).toBe(3);
    expect(difficulty).toBe('normal');
  });

  it('sets the mode without touching the other rows', () => {
    setupStore.getState().setMode('classic');
    expect(setupStore.getState()).toMatchObject({
      mode: 'classic',
      rivals: 3,
      difficulty: 'normal',
    });
  });

  it('sets rivals without touching difficulty, and the other way round', () => {
    setupStore.getState().setRivals(1);
    expect(setupStore.getState()).toMatchObject({ rivals: 1, difficulty: 'normal' });

    setupStore.getState().setDifficulty('hard');
    expect(setupStore.getState()).toMatchObject({ rivals: 1, difficulty: 'hard' });
  });

  it('starts with a random character (spec 0008, AC-9)', () => {
    expect(setupStore.getState().character).toBe('random');
  });

  it('sets the character without touching the other rows (spec 0008, AC-9)', () => {
    setupStore.getState().setCharacter('ember');
    expect(setupStore.getState()).toMatchObject({
      mode: 'blitz',
      rivals: 3,
      difficulty: 'normal',
      character: 'ember',
    });

    setupStore.getState().setCharacter('random');
    expect(setupStore.getState().character).toBe('random');
  });

  it('forgets the character pick on a reset to the defaults (spec 0008, AC-9)', () => {
    setupStore.getState().setCharacter('aegis');
    setupStore.setState(initialSetupState);
    expect(setupStore.getState().character).toBe('random');
  });

  it('keeps its setters after a reset to the defaults', () => {
    setupStore.getState().setRivals(2);
    setupStore.setState(initialSetupState);

    expect(setupStore.getState()).toMatchObject(initialSetupState);
    setupStore.getState().setDifficulty('easy');
    expect(setupStore.getState().difficulty).toBe('easy');
  });
});
