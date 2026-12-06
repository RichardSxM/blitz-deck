// Spec 0013 AC-9, AC-12: Nova's bubble shows the line, dims it on watch steps, shows a nudge and
// Next only when the step waits for it; the drill done card names what is next.
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { coachStore, initialCoachState } from '@/stores/coachStore';
import { color } from '@/ui/theme';

import { CoachBubble } from '../CoachBubble';
import { DrillDoneCard } from '../DrillDoneCard';

beforeEach(() => {
  jest.useFakeTimers();
  coachStore.setState(initialCoachState, true);
});
afterEach(() => jest.useRealTimers());

describe('CoachBubble', () => {
  it('shows nothing before the first line', async () => {
    await render(<CoachBubble onNext={jest.fn()} />);
    expect(screen.queryByTestId('coach-bubble')).toBeNull();
  });

  it('shows the line and Next on a next step, and Next calls back', async () => {
    const onNext = jest.fn();
    await act(async () => coachStore.setState({ line: "Hi, I'm Nova.", showNext: true }));
    await render(<CoachBubble onNext={onNext} />);
    expect(screen.getByTestId('coach-line')).toHaveTextContent("Hi, I'm Nova.");
    fireEvent.press(screen.getByTestId('coach-next'));
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('dims a kept line on a watch step, with no Next', async () => {
    await act(async () => coachStore.setState({ line: 'Tap this one.', lineDim: true }));
    await render(<CoachBubble onNext={jest.fn()} />);
    expect(screen.getByTestId('coach-line')).toHaveStyle({ color: color.ui.inkDim });
    expect(screen.queryByTestId('coach-next')).toBeNull();
  });

  it('shows a nudge', async () => {
    await act(async () =>
      coachStore.setState({ line: 'Tap this one.', nudge: 'Not that one. Try the glowing one.' }),
    );
    await render(<CoachBubble onNext={jest.fn()} />);
    expect(screen.getByTestId('coach-nudge')).toHaveTextContent('Not that one.', { exact: false });
  });

  it('hides under the drill done card', async () => {
    await act(async () => coachStore.setState({ line: 'Tap this one.', panel: 'drillDone' }));
    await render(<CoachBubble onNext={jest.fn()} />);
    expect(screen.queryByTestId('coach-bubble')).toBeNull();
  });
});

describe('DrillDoneCard', () => {
  it('names the next drill and waits for Next', async () => {
    const onNext = jest.fn();
    await act(async () =>
      coachStore.setState({ panel: 'drillDone', doneLine: 'Nice! Next up: Chains.' }),
    );
    await render(<DrillDoneCard onNext={onNext} />);
    expect(screen.getByTestId('drill-done')).toHaveTextContent('Nice! Next up: Chains.', {
      exact: false,
    });
    fireEvent.press(screen.getByTestId('drill-next'));
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});
