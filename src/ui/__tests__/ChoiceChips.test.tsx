// Spec 0006, AC-2, AC-3, AC-9: a chip row is a named radio group with exactly one checked
// radio, a press reports the chip's value, and every chip keeps a 44 point hit area. The flare
// itself runs on the UI thread and is checked on device.
import { render, screen, userEvent, within } from '@testing-library/react-native';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { size } from '@/ui/theme';

import { ChoiceChips } from '../ChoiceChips';
import { DIFFICULTIES, difficultyHint, difficultyLabel } from '../difficulty';

const OPTIONS = [1, 2, 3].map((n) => ({
  value: n,
  label: String(n),
  accessibilityLabel: n === 1 ? '1 rival' : `${n} rivals`,
  testID: `rivals-${n}`,
}));

function Harness({ onChange }: { onChange?: (n: number) => void }) {
  const [value, setValue] = useState(3);
  return (
    <ChoiceChips
      label="Rivals"
      testID="rivals-group"
      options={OPTIONS}
      value={value}
      onChange={(n) => {
        setValue(n);
        onChange?.(n);
      }}
    />
  );
}

describe('ChoiceChips', () => {
  it('is a radio group named by its label, one radio per option', async () => {
    await render(<Harness />);

    // The group is not `accessible` (that would merge its chips on iOS), so RNTL's role query
    // skips it; its role and name are read from the props.
    const group = screen.getByTestId('rivals-group');
    expect(group.props).toMatchObject({
      accessibilityRole: 'radiogroup',
      accessibilityLabel: 'Rivals',
    });
    expect(within(group).getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('radio', { name: '1 rival' })).toBe(screen.getByTestId('rivals-1'));
    expect(screen.getByRole('radio', { name: '3 rivals' })).toBe(screen.getByTestId('rivals-3'));
  });

  it('checks exactly the lit chip, and moves the check on press', async () => {
    const onChange = jest.fn();
    await render(<Harness onChange={onChange} />);
    const checked = () =>
      OPTIONS.filter((o) => screen.getByTestId(o.testID).props.accessibilityState?.checked).map(
        (o) => o.value,
      );

    expect(checked()).toEqual([3]);

    await userEvent.setup().press(screen.getByTestId('rivals-1'));

    expect(onChange).toHaveBeenCalledWith(1);
    expect(checked()).toEqual([1]);
  });

  it('gives every chip a hit area at least 44 tall that shares the row width', async () => {
    await render(<Harness />);

    for (const { testID } of OPTIONS) {
      const style = StyleSheet.flatten(screen.getByTestId(testID).props.style);
      expect(style.minHeight).toBeGreaterThanOrEqual(size.hit.min);
      expect(style.flex).toBe(1);
    }
  });
});

describe('difficulty words', () => {
  it('names each level and gives each its own hint', () => {
    expect(DIFFICULTIES.map(difficultyLabel)).toEqual(['Easy', 'Normal', 'Hard']);
    expect(new Set(DIFFICULTIES.map(difficultyHint)).size).toBe(3);
  });
});
