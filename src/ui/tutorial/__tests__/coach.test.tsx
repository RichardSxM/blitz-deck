// Spec 0013 AC-9, AC-12: Nova's bubble shows the line, dims it on watch steps, shows a nudge and
// Next only when the step waits for it; the drill done card names what is next. Spec 0015 AC-7:
// the last done card of a first run shows the tutorial reward.
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { coachStore, initialCoachState } from '@/stores/coachStore';
import { profileStore, resetProfileForTests } from '@/stores/profileStore';
import { resetSetupForTests, setupStore } from '@/stores/setupStore';
import { color } from '@/ui/theme';

import { CoachBubble } from '../CoachBubble';
import { DrillDoneCard } from '../DrillDoneCard';

jest.mock('@/services/sentry', () => ({ addBreadcrumb: jest.fn() }));

beforeEach(() => {
  jest.useFakeTimers();
  coachStore.setState(initialCoachState, true);
  resetProfileForTests();
  resetSetupForTests();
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

  it('shows no reward on an earlier drill, even with an award kept', async () => {
    const award = profileStore.getState().awardTutorial();
    await act(async () =>
      coachStore.setState({
        panel: 'drillDone',
        doneLine: 'Nice! Next up: Chains.',
        tutorialAward: award,
      }),
    );
    await render(<DrillDoneCard onNext={jest.fn()} />);
    expect(screen.queryByTestId('tutorial-award')).toBeNull();
  });

  it('shows no reward on the last card when nothing was awarded (a replay or a second run)', async () => {
    await act(async () =>
      coachStore.setState({
        panel: 'drillDone',
        lastDrill: true,
        doneLine: "You're ready. Let's play for real!",
      }),
    );
    await render(<DrillDoneCard onNext={jest.fn()} />);
    expect(screen.queryByTestId('tutorial-award')).toBeNull();
    expect(screen.getByTestId('drill-next')).toBeTruthy();
  });

  it('shows the XP bar at level 2 and the Glitch card with Use Glitch before Next (spec 0015 AC-7)', async () => {
    const onNext = jest.fn();
    const award = profileStore.getState().awardTutorial();
    expect(award).not.toBeNull();
    expect(profileStore.getState().fresh).toEqual(['character:glitch']);
    await act(async () =>
      coachStore.setState({
        panel: 'drillDone',
        lastDrill: true,
        doneLine: "You're ready. Let's play for real!",
        tutorialAward: award,
      }),
    );
    jest.useFakeTimers();
    await render(<DrillDoneCard onNext={onNext} />);
    // The reveal (spec 0015 AC-8): the bar fills, bursts, then the card comes.
    expect(screen.queryByTestId('unlock-card')).toBeNull();
    await act(async () => {
      jest.runOnlyPendingTimers();
    });
    jest.useRealTimers();
    expect(screen.getByTestId('tutorial-xp-bar-to-next')).toHaveTextContent('200 XP to level 3');
    expect(screen.getByTestId('tutorial-xp-total')).toHaveTextContent('+40 XP');
    expect(screen.getByTestId('tutorial-level-up')).toHaveTextContent('Level 2!');
    expect(screen.getByTestId('tutorial-xp-bar-level')).toHaveTextContent('Level 2');
    expect(screen.getByTestId('tutorial-xp-bar').props.accessibilityRole).toBe('progressbar');
    expect(screen.getByTestId('unlock-card')).toHaveTextContent('Glitch', { exact: false });
    // A single unlock: no card level Next, only the done card's Next.
    expect(screen.queryByTestId('unlock-next')).toBeNull();
    // Showing the card takes Glitch off the NEW list.
    expect(profileStore.getState().fresh).toEqual([]);
    fireEvent.press(screen.getByTestId('unlock-use'));
    expect(setupStore.getState().character).toBe('glitch');
    fireEvent.press(screen.getByTestId('drill-next'));
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});
