// Spec 0006, AC-2 and AC-5: the setup store starts at Rivals 3 and Normal, the setters
// change one field each, and a reset brings the defaults back.
import { initialSetupState, setupStore } from '../setupStore';

beforeEach(() => setupStore.setState(initialSetupState));

describe('setupStore', () => {
  it('starts at 3 rivals and Normal', () => {
    const { rivals, difficulty } = setupStore.getState();
    expect(rivals).toBe(3);
    expect(difficulty).toBe('normal');
  });

  it('sets rivals without touching difficulty, and the other way round', () => {
    setupStore.getState().setRivals(1);
    expect(setupStore.getState()).toMatchObject({ rivals: 1, difficulty: 'normal' });

    setupStore.getState().setDifficulty('hard');
    expect(setupStore.getState()).toMatchObject({ rivals: 1, difficulty: 'hard' });
  });

  it('keeps its setters after a reset to the defaults', () => {
    setupStore.getState().setRivals(2);
    setupStore.setState(initialSetupState);

    expect(setupStore.getState()).toMatchObject(initialSetupState);
    setupStore.getState().setDifficulty('easy');
    expect(setupStore.getState().difficulty).toBe('easy');
  });
});
