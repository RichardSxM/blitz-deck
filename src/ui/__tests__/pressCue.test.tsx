// Spec 0012 AC-17: `Button` plays `ui.tap` with a `tick` on press (never while disabled), Play
// (`cue="go"`) plays `ui.go` with a `medium`, `cue="none"` is silent, and `ChoiceChips` plays a
// tap only when the selection changes.
import { render, screen, userEvent } from '@testing-library/react-native';
import { useState } from 'react';

import { playCue } from '@/services/audio';
import { haptic } from '@/services/haptics';

import { Button } from '../Button';
import { ChoiceChips } from '../ChoiceChips';

jest.mock('@/services/audio', () => ({ playCue: jest.fn() }));
jest.mock('@/services/haptics', () => ({ haptic: jest.fn() }));

const play = playCue as jest.Mock;
const buzz = haptic as jest.Mock;

beforeEach(() => jest.clearAllMocks());

describe('Button press cues', () => {
  it('taps with a tick by default, before onPress', async () => {
    const onPress = jest.fn(() => expect(play).toHaveBeenCalledWith('ui.tap'));
    await render(<Button variant="secondary" label="Back" onPress={onPress} testID="b" />);
    await userEvent.setup().press(screen.getByTestId('b'));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(buzz).toHaveBeenCalledWith('tick');
  });

  it('plays ui.go with medium for Play', async () => {
    await render(
      <Button variant="primary" label="Play" cue="go" onPress={jest.fn()} testID="play" />,
    );
    await userEvent.setup().press(screen.getByTestId('play'));
    expect(play).toHaveBeenCalledWith('ui.go');
    expect(buzz).toHaveBeenCalledWith('medium');
  });

  it('is silent while disabled and with cue none', async () => {
    const user = userEvent.setup();
    await render(
      <>
        <Button variant="primary" label="A" disabled onPress={jest.fn()} testID="a" />
        <Button variant="primary" label="B" cue="none" onPress={jest.fn()} testID="b" />
      </>,
    );
    await user.press(screen.getByTestId('a'));
    await user.press(screen.getByTestId('b'));
    expect(play).not.toHaveBeenCalled();
    expect(buzz).not.toHaveBeenCalled();
  });
});

describe('ChoiceChips press cues', () => {
  function Harness() {
    const [value, setValue] = useState('a');
    return (
      <ChoiceChips
        label="Pick"
        value={value}
        onChange={setValue}
        options={[
          { value: 'a', label: 'A', testID: 'chip-a' },
          { value: 'b', label: 'B', testID: 'chip-b' },
        ]}
      />
    );
  }

  it('taps when the selection changes, and not on the lit chip', async () => {
    const user = userEvent.setup();
    await render(<Harness />);
    await user.press(screen.getByTestId('chip-a'));
    expect(play).not.toHaveBeenCalled();
    await user.press(screen.getByTestId('chip-b'));
    expect(play).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledWith('ui.tap');
    expect(buzz).toHaveBeenCalledWith('tick');
  });
});
