// Spec 0017 AC-4, AC-5: the Privacy group sits between Help and Purchases (spec 0018). Its analytics toggle writes
// the same record as the card, the crash toggle drives the Sentry switch, both play `tap`, and the
// analytics ID row shows only while analytics is allowed.
import { act, render, screen, userEvent } from '@testing-library/react-native';

import * as analytics from '@/services/analytics';
import * as sentry from '@/services/sentry';
import { defaultPrivacy, privacyStore } from '@/stores/privacyStore';
import * as pressCue from '@/ui/pressCue';

import { ANALYTICS_ID_HINT, ANALYTICS_ID_NONE, SettingsScreen } from '../SettingsScreen';

jest.mock('@/services/appInfo', () => ({
  getAppInfo: () => ({ version: '1.0.0', build: '7', isExpoGo: false, isE2eBuild: false }),
}));

beforeEach(() => {
  jest.restoreAllMocks();
  privacyStore.setState({ ...defaultPrivacy });
  analytics.resetAnalyticsForTests({ key: null, sending: false });
});

const renderSheet = () => render(<SettingsScreen onClose={jest.fn()} onHowToPlay={jest.fn()} />);

describe('the Privacy group', () => {
  it('sits between Help and Purchases with both switches', async () => {
    await renderSheet();
    const headers = screen.getAllByRole('header').map((h) => h.props.children as string);
    expect(headers.slice(1)).toEqual(['Sound', 'Help', 'Privacy', 'Purchases', 'About']);
    expect(screen.getByRole('switch', { name: 'Share gameplay stats' }).props.testID).toBe(
      'setting-analytics',
    );
    expect(screen.getByRole('switch', { name: 'Send crash reports' }).props.testID).toBe(
      'setting-crash-reports',
    );
  });

  it('shows analytics off and no ID row while unanswered or denied', async () => {
    await renderSheet();
    expect(screen.getByTestId('setting-analytics').props.accessibilityState).toMatchObject({
      checked: false,
    });
    expect(screen.queryByTestId('setting-analytics-id')).toBeNull();
  });

  it('turning analytics on writes the same record as "Sure", plays tap and shows the ID row', async () => {
    const cue = jest.spyOn(pressCue, 'playPressCue');
    jest.spyOn(analytics, 'analyticsId').mockReturnValue('anon-123');
    await renderSheet();
    await userEvent.setup().press(screen.getByTestId('setting-analytics'));
    expect(privacyStore.getState()).toMatchObject({
      analytics: 'granted',
      consentVersion: analytics.CONSENT_VERSION,
    });
    expect(cue).toHaveBeenCalledWith('tap');
    expect(await screen.findByText('anon-123')).toBeOnTheScreen();
    expect(screen.getByText('anon-123').props.selectable).toBe(true);
    expect(screen.getByText(ANALYTICS_ID_HINT)).toBeOnTheScreen();
  });

  it('turning it off writes the same as "No thanks" and hides the ID row', async () => {
    privacyStore.getState().answerAnalytics(true, analytics.CONSENT_VERSION, 1);
    await renderSheet();
    expect(screen.getByTestId('setting-analytics-id')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByTestId('setting-analytics'));
    expect(privacyStore.getState().analytics).toBe('denied');
    expect(screen.queryByTestId('setting-analytics-id')).toBeNull();
  });

  it('says so when this build sends nothing', async () => {
    privacyStore.getState().answerAnalytics(true, analytics.CONSENT_VERSION, 1);
    await renderSheet();
    await act(async () => analytics.consentSettled());
    expect(screen.getByText(ANALYTICS_ID_NONE)).toBeOnTheScreen();
  });

  it('the crash toggle drives the Sentry switch and plays tap', async () => {
    const setCrash = jest.spyOn(sentry, 'setCrashReportsEnabled');
    const cue = jest.spyOn(pressCue, 'playPressCue');
    await renderSheet();
    expect(screen.getByTestId('setting-crash-reports').props.accessibilityState).toMatchObject({
      checked: true,
    });
    await userEvent.setup().press(screen.getByTestId('setting-crash-reports'));
    expect(setCrash).toHaveBeenCalledWith(false);
    expect(privacyStore.getState().crashReports).toBe(false);
    expect(cue).toHaveBeenCalledWith('tap');
  });
});
