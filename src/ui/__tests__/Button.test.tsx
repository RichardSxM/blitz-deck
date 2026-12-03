// AC-6, AC-8: buttons fire once per press, do nothing when disabled, speak a name and state,
// and keep a hit area of at least 44 points. The press flare runs on the UI thread and is
// checked on device (verify.md, Controls), not here.
import { render, screen, userEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { Icon } from '@/ui/Icon';
import { size } from '@/ui/theme';

import { Button } from '../Button';

describe('Button', () => {
  it('calls onPress once when pressed', async () => {
    const onPress = jest.fn();
    const user = userEvent.setup();
    await render(<Button variant="primary" label="Play" onPress={onPress} testID="play" />);

    await user.press(screen.getByRole('button', { name: 'Play' }));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('does nothing when disabled and says it is disabled', async () => {
    const onPress = jest.fn();
    const user = userEvent.setup();
    await render(
      <Button variant="primary" label="Play" disabled onPress={onPress} testID="play" />,
    );
    const button = screen.getByRole('button', { name: 'Play' });

    await user.press(button);

    expect(onPress).not.toHaveBeenCalled();
    expect(button).toBeDisabled();
  });

  it('dims to 0.4 when disabled', async () => {
    await render(
      <Button variant="secondary" label="Back" disabled onPress={jest.fn()} testID="b" />,
    );
    expect(StyleSheet.flatten(screen.getByTestId('b').props.style).opacity).toBe(0.4);
  });

  it('is enabled by default', async () => {
    await render(<Button variant="blitz" label="BLITZ!" onPress={jest.fn()} testID="blitz" />);
    expect(screen.getByRole('button', { name: 'BLITZ!' })).toBeEnabled();
  });

  it('gives an icon button its required accessible name', async () => {
    await render(
      <Button
        variant="icon"
        icon={<Icon name="Pause" />}
        accessibilityLabel="Pause"
        onPress={jest.fn()}
        testID="pause"
      />,
    );
    expect(screen.getByRole('button', { name: 'Pause' })).toBeOnTheScreen();
  });

  it('lets an explicit accessibility label win over the visible label', async () => {
    await render(
      <Button
        variant="primary"
        label="Go"
        accessibilityLabel="Start the match"
        onPress={jest.fn()}
        testID="go"
      />,
    );
    expect(screen.getByRole('button', { name: 'Start the match' })).toBeOnTheScreen();
  });

  it.each(['primary', 'secondary', 'blitz'] as const)(
    'keeps the %s label on one line',
    async (variant) => {
      await render(
        <Button variant={variant} label="A long label" onPress={jest.fn()} testID="x" />,
      );
      expect(screen.getByText('A long label').props.numberOfLines).toBe(1);
    },
  );

  it.each(['primary', 'secondary', 'icon', 'blitz'] as const)(
    'has a hit area of at least 44 points (%s)',
    async (variant) => {
      await render(
        variant === 'icon' ? (
          <Button
            variant="icon"
            icon={<Icon name="X" />}
            accessibilityLabel="Close"
            onPress={jest.fn()}
            testID="hit"
          />
        ) : (
          <Button variant={variant} label="Hit" onPress={jest.fn()} testID="hit" />
        ),
      );
      const style = StyleSheet.flatten(screen.getByTestId('hit').props.style);
      expect(style.minHeight).toBeGreaterThanOrEqual(size.hit.min);
      expect(style.minWidth).toBeGreaterThanOrEqual(size.hit.min);
    },
  );
});
