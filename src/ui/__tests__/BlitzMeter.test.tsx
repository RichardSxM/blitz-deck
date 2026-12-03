// AC-7, AC-8: the meter shows and speaks "n of max", stays inside 0 to max, and its count
// text does not grow with the OS text size.
import { render, screen } from '@testing-library/react-native';

import { BlitzMeter } from '../BlitzMeter';

function meter() {
  return screen.getByTestId('meter');
}

describe('BlitzMeter', () => {
  it('speaks its value as a progress bar', async () => {
    await render(<BlitzMeter value={3} max={5} testID="meter" />);

    expect(meter().props.accessibilityRole).toBe('progressbar');
    expect(meter().props.accessibilityLabel).toBe('Blitz meter, 3 of 5');
    expect(meter().props.accessibilityValue).toEqual({ min: 0, max: 5, now: 3 });
  });

  it('shows the count as n/max', async () => {
    await render(<BlitzMeter value={3} max={5} testID="meter" />);
    expect(screen.getByText('3/5')).toBeOnTheScreen();
  });

  it.each([
    [0, 0],
    [5, 5],
    [9, 5],
    [-2, 0],
    [2.6, 3],
  ])('clamps a value of %p to %p', async (value, now) => {
    await render(<BlitzMeter value={value} max={5} testID="meter" />);
    expect(meter().props.accessibilityValue.now).toBe(now);
    expect(meter().props.accessibilityLabel).toBe(`Blitz meter, ${now} of 5`);
  });

  it('never has fewer than one step', async () => {
    await render(<BlitzMeter value={0} max={0} testID="meter" />);
    expect(meter().props.accessibilityValue).toEqual({ min: 0, max: 1, now: 0 });
  });

  it('keeps the count a fixed size under OS text scaling', async () => {
    await render(<BlitzMeter value={1} max={5} testID="meter" />);
    expect(screen.getByText('1/5').props.allowFontScaling).toBe(false);
  });
});
