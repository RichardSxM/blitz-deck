// AC-7, AC-8: the chip speaks name, count and turn; the turn shows a marker, not color alone;
// long names truncate while the count stays fixed.
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { chipLabel, PlayerChip } from '../PlayerChip';

const MARKER = 'M0 0 L8 5 L0 10 Z';

function markersIn(testID: string): number {
  return screen.getByTestId(testID).queryAll((node) => node.props.d === MARKER).length;
}

describe('chipLabel', () => {
  it('says their turn for the active player', () => {
    expect(chipLabel('Nova', 4, true)).toBe('Nova, 4 cards, their turn');
  });

  it('leaves the turn out for others', () => {
    expect(chipLabel('Rex', 7, false)).toBe('Rex, 7 cards');
  });

  it('uses the singular for one card', () => {
    expect(chipLabel('Ivy', 1, false)).toBe('Ivy, 1 card');
  });

  it('puts the tag after the name (spec 0005, AC-3)', () => {
    expect(chipLabel('Volt', 5, true, { tag: 'Aggro' })).toBe('Volt, Aggro, 5 cards, their turn');
    expect(chipLabel('Nova', 1, false, { tag: 'Careful' })).toBe('Nova, Careful, 1 card');
  });

  it('uses the plural for zero cards', () => {
    expect(chipLabel('Ivy', 0, false)).toBe('Ivy, 0 cards');
  });
});

describe('PlayerChip', () => {
  it('reads the active player and marks it selected', async () => {
    await render(<PlayerChip name="Nova" cardCount={4} active testID="chip" />);
    const chip = screen.getByTestId('chip');

    expect(chip.props.accessibilityLabel).toBe('Nova, 4 cards, their turn');
    expect(chip.props.accessibilityState).toEqual({ selected: true });
  });

  it('shows the turn marker and a thicker outline only when active', async () => {
    await render(
      <>
        <PlayerChip name="Nova" cardCount={4} active testID="on" />
        <PlayerChip name="Rex" cardCount={7} active={false} testID="off" />
      </>,
    );
    const on = StyleSheet.flatten(screen.getByTestId('on').props.style);
    const off = StyleSheet.flatten(screen.getByTestId('off').props.style);

    expect(markersIn('on')).toBe(1);
    expect(markersIn('off')).toBe(0);
    expect(Number(on.borderWidth)).toBeGreaterThan(Number(off.borderWidth));
  });

  it('truncates a long name to one line with a tail ellipsis', async () => {
    const name = 'Maximilian the Extremely Long Named Bot';
    await render(<PlayerChip name={name} cardCount={12} active={false} testID="chip" />);
    const text = screen.getByText(name);

    expect(text.props.numberOfLines).toBe(1);
    expect(text.props.ellipsizeMode).toBe('tail');
  });

  it('keeps the card count a fixed size', async () => {
    await render(<PlayerChip name="Rex" cardCount={12} active={false} testID="chip" />);
    expect(screen.getByText('12').props.allowFontScaling).toBe(false);
  });

  it('shows a bot style tag under its name and reads it in the label (spec 0005, AC-3)', async () => {
    await render(<PlayerChip name="Volt" tag="Aggro" cardCount={5} active testID="chip" />);
    expect(screen.getByTestId('chip-tag')).toBeTruthy();
    expect(screen.getByText('Aggro').props.numberOfLines).toBe(1);
    expect(screen.getByTestId('chip').props.accessibilityLabel).toBe(
      'Volt, Aggro, 5 cards, their turn',
    );
  });

  it('has no tag line without a tag', async () => {
    await render(<PlayerChip name="You" cardCount={5} active={false} testID="chip" />);
    expect(screen.queryByTestId('chip-tag')).toBeNull();
  });
});
