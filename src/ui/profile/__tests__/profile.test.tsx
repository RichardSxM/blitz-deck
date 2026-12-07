// Spec 0015 AC-11, AC-12, AC-14: the profile screen's sections, the locker's preview and equip
// rules, NEW clearing on close, and where the equipped looks apply.
import { act, render, screen, userEvent } from '@testing-library/react-native';
import { Text } from 'react-native';

import { STARTERS, xpToReach } from '@/match/progression';
import { profileStore, resetProfileForTests } from '@/stores/profileStore';
import { EquippedBackProvider, EquippedTableProvider } from '@/ui/progress/EquippedLook';
import { composeTheme, looks, useTheme } from '@/ui/theme';

import { ProfileScreen } from '../ProfileScreen';
import { trackRows, winRateLabel } from '../profileModel';

jest.mock('@/render/effects/TableBackground', () => ({ TableBackground: () => null }));
jest.mock('@/services/sentry', () => ({ addBreadcrumb: jest.fn() }));

beforeEach(() => {
  resetProfileForTests();
});

describe('profile model (AC-11)', () => {
  it('marks each track level got, next or later', () => {
    const rows = trackRows(3);
    expect(rows).toHaveLength(9);
    expect(rows.map((r) => r.mark)).toEqual([
      'got',
      'got',
      'got',
      'next',
      'later',
      'later',
      'later',
      'later',
      'later',
    ]);
    expect(rows[1]?.label).toBe('Level 2, Got: Glitch');
    expect(rows[3]?.label).toBe('Level 4, Next: Rooftop');
  });

  it('rounds the win rate to a whole percent, and says None yet at 0 matches', () => {
    expect(winRateLabel({ matches: 0, wins: 0 })).toBe('None yet');
    expect(winRateLabel({ matches: 3, wins: 1 })).toBe('33%');
    expect(winRateLabel({ matches: 8, wins: 5 })).toBe('63%');
    expect(winRateLabel({ matches: 4, wins: 4 })).toBe('100%');
  });
});

describe('profile screen (AC-11)', () => {
  it('shows the level, the track, the locker and the stats, top to bottom', async () => {
    profileStore.setState({
      xp: 300,
      owned: [...STARTERS, 'character:glitch', 'cardBack:circuit'],
    });
    await render(<ProfileScreen onClose={jest.fn()} />);
    expect(screen.getByTestId('profile-level')).toHaveTextContent('3');
    const bar = screen.getByTestId('profile-xp-bar');
    expect(bar.props.accessibilityRole).toBe('progressbar');
    expect(bar.props.accessibilityValue).toMatchObject({ min: 0, max: 320, now: 60 });
    expect(screen.getByTestId('profile-xp-bar-to-next')).toHaveTextContent('260 XP to level 4');
    expect(screen.getByTestId('track-level-4-mark')).toHaveTextContent('Next');
    expect(screen.queryByTestId('profile-track-maxed')).toBeNull();
    expect(screen.getByTestId('profile-locker')).toBeTruthy();
    expect(screen.getByTestId('stat-win-rate-value')).toHaveTextContent('None yet');
  });

  it('reads Everything unlocked past the last level', async () => {
    profileStore.setState({ xp: xpToReach(10) });
    await render(<ProfileScreen onClose={jest.fn()} />);
    expect(screen.getByTestId('profile-track-maxed')).toHaveTextContent(
      'Everything unlocked. Your level keeps counting.',
    );
    expect(screen.getByTestId('track-level-9-mark')).toHaveTextContent('Got');
  });

  it('lists lifetime stats and wins for all four characters, locked ones included', async () => {
    const stats = profileStore.getState().stats;
    profileStore.setState({
      stats: {
        ...stats,
        matches: 8,
        wins: 5,
        bestChain: 4,
        slams: 3,
        powersFired: 6,
        winsByCharacter: { frostbyte: 2, ember: 3, glitch: 0, aegis: 0 },
      },
    });
    await render(<ProfileScreen onClose={jest.fn()} />);
    expect(screen.getByTestId('stat-matches-value')).toHaveTextContent('8');
    expect(screen.getByTestId('stat-wins-value')).toHaveTextContent('5');
    expect(screen.getByTestId('stat-win-rate-value')).toHaveTextContent('63%');
    expect(screen.getByTestId('stat-best-chain-value')).toHaveTextContent('4');
    expect(screen.getByTestId('stat-slams-value')).toHaveTextContent('3');
    expect(screen.getByTestId('stat-powers-value')).toHaveTextContent('6');
    expect(screen.getByTestId('stat-wins-ember-value')).toHaveTextContent('3');
    expect(screen.getByTestId('stat-wins-aegis-value')).toHaveTextContent('0');
  });

  it('goes back through onClose', async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    await render(<ProfileScreen onClose={onClose} />);
    await user.press(screen.getByTestId('profile-back'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('locker (AC-12)', () => {
  const owned = [...STARTERS, 'character:glitch', 'cardBack:circuit', 'table:rooftop'] as const;

  it('keeps Equip disabled until a preview differs from what is equipped', async () => {
    profileStore.setState({ xp: xpToReach(4), owned: [...owned] });
    await render(<ProfileScreen onClose={jest.fn()} />);
    const equip = () => screen.getByTestId('locker-equip');
    expect(equip().props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByTestId('locker-blitz').props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(screen.getByTestId('locker-preview').props.accessibilityLabel).toBe(
      'Preview: BLITZ! card back on the Neon Grid table',
    );
  });

  it('previews one back and one table, then equips both at once', async () => {
    const user = userEvent.setup();
    profileStore.setState({ xp: xpToReach(4), owned: [...owned] });
    await render(<ProfileScreen onClose={jest.fn()} />);
    await user.press(screen.getByTestId('locker-circuit'));
    await user.press(screen.getByTestId('locker-rooftop'));
    expect(screen.getByTestId('locker-preview').props.accessibilityLabel).toBe(
      'Preview: Circuit card back on the Rooftop table',
    );
    // A preview changes nothing until Equip.
    expect(profileStore.getState().equipped).toEqual({ cardBack: 'blitz', table: 'neonGrid' });
    expect(screen.getByTestId('locker-equip').props.accessibilityState).toMatchObject({
      disabled: false,
    });
    await user.press(screen.getByTestId('locker-equip'));
    expect(profileStore.getState().equipped).toEqual({ cardBack: 'circuit', table: 'rooftop' });
    expect(screen.getByTestId('locker-equip').props.accessibilityState).toMatchObject({
      disabled: true,
    });
    expect(screen.getByTestId('locker-circuit-equipped')).toBeTruthy();
  });

  it('follows the equipped look when it changes while the locker is open', async () => {
    profileStore.setState({ xp: xpToReach(4), owned: [...owned] });
    await render(<ProfileScreen onClose={jest.fn()} />);
    // An unlock card's Equip, say, while the screen is up.
    await act(() => profileStore.getState().equip('table', 'rooftop'));
    expect(screen.getByTestId('locker-preview').props.accessibilityLabel).toBe(
      'Preview: BLITZ! card back on the Rooftop table',
    );
    expect(screen.getByTestId('locker-rooftop').props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(screen.getByTestId('locker-equip').props.accessibilityState).toMatchObject({
      disabled: true,
    });
  });

  it('dims a locked tile with its level, reports disabled and ignores taps', async () => {
    const user = userEvent.setup();
    profileStore.setState({ xp: xpToReach(4), owned: [...owned] });
    await render(<ProfileScreen onClose={jest.fn()} />);
    const tile = screen.getByTestId('locker-deepTide');
    expect(tile.props.accessibilityRole).toBe('button');
    expect(tile.props.accessibilityState).toMatchObject({ disabled: true, selected: false });
    expect(tile.props.accessibilityLabel).toBe('Deep Tide, Table, Level 7');
    expect(screen.getByTestId('locker-deepTide-locked')).toHaveTextContent('Level 7');
    await user.press(tile);
    expect(screen.getByTestId('locker-preview').props.accessibilityLabel).toContain(
      'Neon Grid table',
    );
    expect(screen.getByTestId('locker-equip').props.accessibilityState).toMatchObject({
      disabled: true,
    });
  });

  it('shows NEW on fresh backs and tables, and closing clears only those', async () => {
    profileStore.setState({
      xp: xpToReach(4),
      owned: [...owned],
      fresh: ['character:glitch', 'cardBack:circuit', 'table:rooftop'],
    });
    const view = await render(<ProfileScreen onClose={jest.fn()} />);
    expect(screen.getByTestId('locker-circuit-new')).toBeTruthy();
    expect(screen.getByTestId('locker-rooftop-new')).toBeTruthy();
    expect(screen.getByTestId('locker-circuit').props.accessibilityLabel).toMatch(/, NEW$/);
    expect(profileStore.getState().fresh).toHaveLength(3);
    await view.unmount();
    expect(profileStore.getState().fresh).toEqual(['character:glitch']);
  });
});

describe('where looks apply (AC-14)', () => {
  function Probe({ id }: { id: string }) {
    const theme = useTheme();
    return (
      <Text testID={id}>
        {theme.cardBack.frame}|{theme.table.bg}
      </Text>
    );
  }

  it('puts the equipped back at the root on Neon Grid, and the equipped table only inside', async () => {
    profileStore.setState({
      owned: [...STARTERS, 'cardBack:afterglow', 'table:deepTide'],
      equipped: { cardBack: 'afterglow', table: 'deepTide' },
    });
    await render(
      <EquippedBackProvider>
        <Probe id="home" />
        <EquippedTableProvider>
          <Probe id="match" />
        </EquippedTableProvider>
      </EquippedBackProvider>,
    );
    expect(screen.getByTestId('home')).toHaveTextContent(
      `${looks.cardBack.afterglow.frame}|${looks.table.neonGrid.bg}`,
    );
    expect(screen.getByTestId('match')).toHaveTextContent(
      `${looks.cardBack.afterglow.frame}|${looks.table.deepTide.bg}`,
    );
  });

  it('keeps the default look exactly as before', () => {
    expect(composeTheme('blitz', 'neonGrid')).toEqual({
      cardBack: { body: '#0e0a22', frame: '#8b7bff', logo: '#8b7bff' },
      table: { bg: '#0b0820', bgCenter: '#140f38', grid: '#7c6cff21', vignette: '#0000008c' },
    });
    expect(composeTheme('circuit', 'rooftop')).toBe(composeTheme('circuit', 'rooftop'));
  });
});
