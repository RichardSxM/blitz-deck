// Spec 0017 AC-1, AC-2: the consent card's copy, roles and testIDs, the two equal buttons, one
// answer per tap burst, Android back swallowed, and the privacy link only once #19 sets its URL.
import { render, screen, userEvent } from '@testing-library/react-native';
import { BackHandler } from 'react-native';

import * as analytics from '@/services/analytics';
import { LEGAL_URLS, openLegalPage } from '@/services/legal';
import { defaultPrivacy, privacyStore } from '@/stores/privacyStore';
import * as pressCue from '@/ui/pressCue';

import { CONSENT_BODY, CONSENT_CRASH_LINE, CONSENT_TITLE, ConsentCard } from '../ConsentCard';

jest.mock('@/services/legal', () => ({
  ...jest.requireActual<typeof import('@/services/legal')>('@/services/legal'),
  openLegalPage: jest.fn(() => Promise.resolve()),
}));

let backHandler: (() => boolean) | null = null;

beforeEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
  privacyStore.setState({ ...defaultPrivacy });
  analytics.resetAnalyticsForTests({ key: null, sending: false });
  LEGAL_URLS.privacy = null;
  backHandler = null;
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_e, handler) => {
    backHandler = handler as () => boolean;
    return { remove: jest.fn() };
  });
});

describe('ConsentCard', () => {
  it('shows the title as a header, the body, the crash line and two buttons', async () => {
    await render(<ConsentCard onDone={jest.fn()} />);
    expect(screen.getByRole('header', { name: CONSENT_TITLE })).toBeOnTheScreen();
    expect(screen.getByText(CONSENT_BODY)).toBeOnTheScreen();
    expect(screen.getByText(CONSENT_CRASH_LINE)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Sure' }).props.testID).toBe('consent-yes');
    expect(screen.getByRole('button', { name: 'No thanks' }).props.testID).toBe('consent-no');
  });

  it('"Sure" records a yes at the current version, plays tap and closes', async () => {
    const cue = jest.spyOn(pressCue, 'playPressCue');
    const onDone = jest.fn();
    await render(<ConsentCard onDone={onDone} />);
    await userEvent.setup().press(screen.getByTestId('consent-yes'));
    expect(privacyStore.getState()).toMatchObject({
      analytics: 'granted',
      consentVersion: analytics.CONSENT_VERSION,
    });
    expect(privacyStore.getState().answeredAt).toEqual(expect.any(Number));
    expect(cue).toHaveBeenCalledWith('tap');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('"No thanks" records a no and closes', async () => {
    const onDone = jest.fn();
    await render(<ConsentCard onDone={onDone} />);
    await userEvent.setup().press(screen.getByTestId('consent-no'));
    expect(privacyStore.getState().analytics).toBe('denied');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('answers once for a tap burst across both buttons', async () => {
    const answer = jest.spyOn(analytics, 'answerAnalytics');
    const onDone = jest.fn();
    await render(<ConsentCard onDone={onDone} />);
    const user = userEvent.setup();
    await user.press(screen.getByTestId('consent-no'));
    await user.press(screen.getByTestId('consent-yes'));
    await user.press(screen.getByTestId('consent-no'));
    expect(answer).toHaveBeenCalledTimes(1);
    expect(answer).toHaveBeenCalledWith(false);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(privacyStore.getState().analytics).toBe('denied');
  });

  it('swallows Android back, so only the buttons close it', async () => {
    const onDone = jest.fn();
    await render(<ConsentCard onDone={onDone} />);
    expect(backHandler?.()).toBe(true);
    expect(onDone).not.toHaveBeenCalled();
    expect(privacyStore.getState().analytics).toBe('unanswered');
  });

  it('hides the privacy link until its URL is set', async () => {
    await render(<ConsentCard onDone={jest.fn()} />);
    expect(screen.queryByTestId('consent-privacy')).toBeNull();
  });

  it('shows the privacy link as a link once the URL is set, and opens it', async () => {
    LEGAL_URLS.privacy = 'https://example.com/privacy';
    await render(<ConsentCard onDone={jest.fn()} />);
    const link = screen.getByRole('link', { name: 'Privacy policy' });
    expect(link.props.testID).toBe('consent-privacy');
    await userEvent.setup().press(link);
    expect(openLegalPage).toHaveBeenCalledWith('privacy');
    expect(privacyStore.getState().analytics).toBe('unanswered');
  });
});
