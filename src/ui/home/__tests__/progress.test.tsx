// Spec 0015 AC-8, AC-10, AC-13, AC-19: the Home level badge, locked characters in the
// picker and on Home, the dev reset, and the result panel's XP block with its unlock cards.
import { act, render, screen, userEvent } from '@testing-library/react-native';

import { STARTERS, type UnlockId } from '@/match/progression';
import { matchStore, type ResultSummary } from '@/stores/matchStore';
import { profileStore, resetProfileForTests, type AwardResult } from '@/stores/profileStore';
import { resetSetupForTests, setupStore } from '@/stores/setupStore';
import { ResultPanel } from '@/ui/match/ResultPanel';

import { CharacterPicker } from '../CharacterPicker';
import { HomeScreen, resetIntroForTests } from '../HomeScreen';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appVariant: 'development' } } },
}));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/render/effects/TableBackground', () => ({ TableBackground: () => null }));
jest.mock('@/render/effects/SlamFx', () => ({ SlamFx: () => null }));
jest.mock('@/render/effects/BombBlast', () => ({ BombBlast: () => null }));
jest.mock('@/services/sentry', () => ({
  sentryEnabled: false,
  sendTestError: jest.fn(),
  throwTestCrash: jest.fn(),
  addBreadcrumb: jest.fn(),
}));

beforeEach(() => {
  resetSetupForTests();
  resetIntroForTests();
  resetProfileForTests();
});

describe('Home level badge (AC-10)', () => {
  it('shows the level inside the ring and opens the profile', async () => {
    const user = userEvent.setup();
    const onOpenProfile = jest.fn();
    profileStore.setState({ xp: 300 });
    await render(<HomeScreen onPlay={jest.fn()} onOpenProfile={onOpenProfile} />);
    const badge = screen.getByTestId('profile-button');
    expect(badge.props.accessibilityRole).toBe('button');
    expect(badge.props.accessibilityLabel).toBe(
      'Level 3, 60 of 320 XP to the next level, open profile',
    );
    expect(screen.getByTestId('profile-level')).toHaveTextContent('3');
    expect(screen.queryByTestId('profile-new-dot')).toBeNull();
    await user.press(badge);
    expect(onOpenProfile).toHaveBeenCalledTimes(1);
  });

  it('carries a NEW dot and says so while fresh is not empty', async () => {
    profileStore.setState({
      owned: [...STARTERS, 'character:glitch'],
      fresh: ['character:glitch'],
    });
    await render(<HomeScreen onPlay={jest.fn()} />);
    expect(screen.getByTestId('profile-new-dot')).toBeTruthy();
    expect(screen.getByTestId('profile-button').props.accessibilityLabel).toMatch(/, new unlocks$/);
  });
});

describe('locked characters (AC-13)', () => {
  it('shows a locked saved pick as Random on Home, and Play sends random', async () => {
    const user = userEvent.setup();
    const onPlay = jest.fn();
    setupStore.getState().setCharacter('aegis');
    await render(<HomeScreen onPlay={onPlay} />);
    expect(screen.getByTestId('character-tile').props.accessibilityLabel).toBe('Character, Random');
    await user.press(screen.getByTestId('play-button'));
    expect(onPlay).toHaveBeenCalledWith(4, 'normal', 'blitz', 'random');
  });

  it('dims and disables locked rows with their level, and checks Random for a locked pick', async () => {
    const user = userEvent.setup();
    const onDone = jest.fn();
    setupStore.getState().setCharacter('glitch');
    await render(<CharacterPicker onDone={onDone} />);
    const aegis = screen.getByTestId('character-aegis');
    expect(aegis.props.accessibilityState).toMatchObject({ disabled: true, checked: false });
    expect(aegis.props.accessibilityLabel).toMatch(/, Level 5$/);
    expect(screen.getByTestId('character-glitch-locked')).toHaveTextContent('Level 2');
    expect(screen.getByTestId('character-random').props.accessibilityState.checked).toBe(true);
    expect(screen.queryByTestId('character-ember-locked')).toBeNull();

    await user.press(aegis);
    expect(onDone).not.toHaveBeenCalled();
    expect(setupStore.getState().character).toBe('glitch');
  });

  it('shows NEW on fresh owned characters and clears them when the picker closes', async () => {
    profileStore.setState({
      owned: [...STARTERS, 'character:glitch', 'cardBack:circuit'],
      fresh: ['character:glitch', 'cardBack:circuit'],
    });
    const view = await render(<CharacterPicker onDone={jest.fn()} />);
    expect(screen.getByTestId('character-glitch-new')).toBeTruthy();
    expect(profileStore.getState().fresh).toContain('character:glitch');
    await view.unmount();
    expect(profileStore.getState().fresh).toEqual(['cardBack:circuit']);
  });
});

describe('dev reset (AC-19)', () => {
  it('restores the default record', async () => {
    const user = userEvent.setup();
    profileStore.setState({ xp: 999, owned: [...STARTERS, 'character:glitch'] });
    await render(<HomeScreen onPlay={jest.fn()} />);
    await user.press(screen.getByTestId('dev-reset-profile'));
    expect(profileStore.getState().xp).toBe(0);
    expect(profileStore.getState().owned).toEqual([...STARTERS]);
  });

  it('steps the level up and down from the dev tools', async () => {
    const user = userEvent.setup();
    await render(<HomeScreen onPlay={jest.fn()} />);
    await user.press(screen.getByTestId('dev-level-up'));
    await user.press(screen.getByTestId('dev-level-up'));
    expect(profileStore.getState().xp).toBe(240);
    expect(screen.getByText('Profile set to level 3')).toBeTruthy();
    await user.press(screen.getByTestId('dev-level-down'));
    expect(profileStore.getState().xp).toBe(40);
    expect(profileStore.getState().owned).toEqual([...STARTERS, 'character:glitch']);
  });
});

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

function summary(a: AwardResult | null): ResultSummary {
  return {
    rows: [
      { seat: 0, name: 'You', place: 1, cardsLeft: 0 },
      { seat: 1, name: 'Volt', place: 2, cardsLeft: 4 },
    ],
    you: { cardsPlayed: 12, stacksPassed: 0, blitzMisses: 0 },
    longestChain: 3,
    powersFired: 1,
    slams: 1,
    timeouts: 0,
    blasts: 0,
    matchTimeMs: 90_000,
    turnCount: 30,
    reason: 'out',
    youWon: true,
    award: a,
    bonusClaimed: false,
  };
}

async function showResult(a: AwardResult | null, owned: UnlockId[] = [...STARTERS]) {
  const fresh = a ? a.unlocked : [];
  profileStore.setState({ xp: a?.xpAfter ?? 0, owned: [...owned, ...fresh], fresh });
  await act(async () =>
    matchStore.setState({ overlay: 'result', result: summary(a), difficulty: 'hard' }),
  );
  await render(<ResultPanel onRematch={jest.fn()} onHome={jest.fn()} />);
  // Run the reveal to its end (spec 0015 AC-8): the cards come last.
  await act(async () => {
    jest.runOnlyPendingTimers();
  });
}

describe('result panel XP (AC-8, at the end of the reveal)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('lists the lines, the multiplier, the total and the bar at the new level', async () => {
    await showResult(award());
    expect(screen.getByTestId('xp-line-finished').props.accessibilityLabel).toBe(
      'Finished, +40 XP',
    );
    expect(screen.getByTestId('xp-line-multiplier')).toHaveTextContent('Hard ×1.5');
    expect(screen.getByTestId('xp-total')).toHaveTextContent('+240 XP');
    expect(screen.getByTestId('xp-level-up')).toHaveTextContent('Level 3!');
    expect(screen.getByTestId('result-xp-bar-level')).toHaveTextContent('Level 3');
    expect(screen.getByTestId('result-xp-bar-to-next')).toHaveTextContent('320 XP to level 4');
    expect(screen.getByTestId('result-xp-bar').props.accessibilityRole).toBe('progressbar');
  });

  it('shows no XP block for a drill or a runner without a profile', async () => {
    await showResult(null);
    expect(screen.queryByTestId('award-block')).toBeNull();
  });

  it('shows the unlock cards one at a time, and Use and Equip work', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    await showResult(award());
    expect(screen.getAllByTestId('unlock-card')).toHaveLength(1);
    expect(screen.getByTestId('unlock-card')).toHaveTextContent(/Glitch/);
    // Showing a card takes its item off the NEW list.
    expect(profileStore.getState().fresh).toEqual(['cardBack:circuit']);

    await user.press(screen.getByTestId('unlock-use'));
    expect(setupStore.getState().character).toBe('glitch');
    expect(screen.getByTestId('unlock-use')).toHaveTextContent('Playing as Glitch');

    await user.press(screen.getByTestId('unlock-next'));
    expect(screen.getByTestId('unlock-card')).toHaveTextContent(/Circuit/);
    expect(profileStore.getState().fresh).toEqual([]);
    await user.press(screen.getByTestId('unlock-equip'));
    expect(profileStore.getState().equipped.cardBack).toBe('circuit');
    expect(screen.getByTestId('unlock-equip')).toHaveTextContent('Equipped');

    await user.press(screen.getByTestId('unlock-next'));
    expect(screen.queryByTestId('unlock-card')).toBeNull();
    expect(screen.getByTestId('rematch-button')).toBeTruthy();
  });

  it('shows no multiplier line on Easy and no level up without one', async () => {
    await showResult(
      award({
        lines: [{ key: 'finished', xp: 40 }],
        multiplier: 1,
        total: 40,
        xpBefore: 50,
        xpAfter: 90,
        levelBefore: 2,
        levelAfter: 2,
        unlocked: [],
      }),
    );
    expect(screen.queryByTestId('xp-line-multiplier')).toBeNull();
    expect(screen.queryByTestId('xp-level-up')).toBeNull();
    expect(screen.queryByTestId('unlock-card')).toBeNull();
  });
});
