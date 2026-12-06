// Spec 0014 AC-3: the neon Toggle is a switch with its checked state and label, the whole row
// flips it, it plays no sound itself, and it keeps a 44 point hit area. The thumb's slide runs
// on the UI thread and is checked on device, not here.
import { render, screen, userEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import * as pressCue from '@/ui/pressCue';
import { size } from '@/ui/theme';

import { Toggle } from '../Toggle';

describe('Toggle', () => {
  it('is a switch named by its label, reporting its checked state', async () => {
    await render(<Toggle label="Music" value testID="t" onChange={jest.fn()} />);
    const toggle = screen.getByRole('switch', { name: 'Music' });
    expect(toggle).toBeChecked();
    expect(toggle.props.testID).toBe('t');
  });

  it('reports off as not checked', async () => {
    await render(<Toggle label="Music" value={false} testID="t" onChange={jest.fn()} />);
    expect(screen.getByRole('switch', { name: 'Music' })).not.toBeChecked();
  });

  it.each([true, false])(
    'calls onChange with the opposite of %s, and plays no cue',
    async (value) => {
      const cue = jest.spyOn(pressCue, 'playPressCue');
      const onChange = jest.fn();
      await render(<Toggle label="Haptics" value={value} testID="t" onChange={onChange} />);

      await userEvent.setup().press(screen.getByTestId('t'));

      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenCalledWith(!value);
      expect(cue).not.toHaveBeenCalled();
      cue.mockRestore();
    },
  );

  it('keeps the whole row at least 44 tall', async () => {
    await render(<Toggle label="Sound effects" value testID="t" onChange={jest.fn()} />);
    const style = StyleSheet.flatten(screen.getByTestId('t').props.style);
    expect(style.minHeight).toBeGreaterThanOrEqual(size.hit.min);
  });
});
