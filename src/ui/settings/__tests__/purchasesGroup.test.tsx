// Spec 0018 AC-7 to AC-9, AC-12: the Settings Purchases group on the fake store. Remove ads shows
// once the product loads, with the store's price; "Purchase pending" while it waits; "Ads
// removed" with a check, not tappable, once owned. Restore is always there. The status line is a
// polite live region and clears when Settings closes. Ad privacy choices shows only when Google
// requires it.
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import * as ads from '@/services/ads';
import {
  initPurchases,
  MSG_NOTHING_TO_RESTORE,
  MSG_REMOVED,
  resetPurchasesForTests,
} from '@/services/purchases';
import {
  chooseFakeStore,
  FAKE_PENDING_MS,
  resetFakePurchasesForTests,
} from '@/services/purchasesFake';
import { setKeyValueForTests } from '@/stores/persist';
import { defaultPurchase, purchaseStore } from '@/stores/purchaseStore';
import { FakeStoreHost } from '@/ui/ads/FakeStoreHost';

import {
  AD_PRIVACY_LABEL,
  ADS_REMOVED_LABEL,
  PURCHASE_PENDING_LABEL,
  REMOVE_ADS_LABEL,
  RESTORE_LABEL,
  SettingsScreen,
} from '../SettingsScreen';

jest.mock('@/services/appInfo', () => ({
  getAppInfo: () => ({ version: '1.0.0', build: '7', isExpoGo: false, isE2eBuild: false }),
}));

async function flush(ms = 0) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

async function renderSheet() {
  return render(
    <>
      <SettingsScreen onClose={jest.fn()} onHowToPlay={jest.fn()} />
      <FakeStoreHost />
    </>,
  );
}

beforeEach(() => {
  jest.useFakeTimers({ now: 30_000_000 });
  jest.restoreAllMocks();
  setKeyValueForTests(null);
  purchaseStore.setState({ ...defaultPurchase });
  resetPurchasesForTests();
  resetFakePurchasesForTests();
});

afterEach(() => {
  resetPurchasesForTests();
  resetFakePurchasesForTests();
  jest.useRealTimers();
});

describe('the Purchases group (AC-7)', () => {
  it('sits before About, with Restore always and no Remove ads row before the product loads', async () => {
    await renderSheet();
    const headers = screen.getAllByRole('header').map((h) => h.props.children as string);
    expect(headers.slice(1)).toEqual(['Sound', 'Help', 'Privacy', 'Purchases', 'About']);
    expect(screen.getByRole('button', { name: RESTORE_LABEL }).props.testID).toBe(
      'setting-restore-purchases',
    );
    expect(screen.queryByTestId('setting-remove-ads')).toBeNull();
  });

  it('shows Remove ads with the store price, then Ads removed with no button after buying', async () => {
    initPurchases();
    await renderSheet();
    await flush();
    const row = screen.getByRole('button', { name: `${REMOVE_ADS_LABEL}, $2.99` });
    expect(row.props.testID).toBe('setting-remove-ads');
    await fireEvent.press(row);
    await flush();
    await fireEvent.press(screen.getByTestId('fake-store-buy'));
    await flush();
    expect(screen.getByTestId('setting-remove-ads').props.accessibilityLabel).toBe(
      ADS_REMOVED_LABEL,
    );
    expect(screen.queryByRole('button', { name: /Remove ads/ })).toBeNull();
    const status = screen.getByTestId('purchase-status');
    expect(status.props.accessibilityLiveRegion).toBe('polite');
    expect(status.props.children).toBe(MSG_REMOVED);
  });

  it('reads Purchase pending while a purchase waits', async () => {
    initPurchases();
    await renderSheet();
    await flush();
    await fireEvent.press(screen.getByTestId('setting-remove-ads'));
    await flush();
    await fireEvent.press(screen.getByTestId('fake-store-pending'));
    await flush();
    expect(screen.getByTestId('setting-remove-ads').props.accessibilityLabel).toBe(
      PURCHASE_PENDING_LABEL,
    );
    await flush(FAKE_PENDING_MS);
    expect(screen.getByTestId('setting-remove-ads').props.accessibilityLabel).toBe(
      ADS_REMOVED_LABEL,
    );
  });

  it('Restore shows its line, and leaving Settings clears it', async () => {
    initPurchases();
    const view = await renderSheet();
    await flush();
    await fireEvent.press(screen.getByTestId('setting-restore-purchases'));
    await flush();
    expect(screen.getByTestId('purchase-status').props.children).toBe(MSG_NOTHING_TO_RESTORE);
    await view.unmount();
    initPurchases();
    await renderSheet();
    expect(screen.getByTestId('purchase-status').props.children).toBe('');
  });

  it('cancel leaves the row as it was', async () => {
    initPurchases();
    await renderSheet();
    await flush();
    await fireEvent.press(screen.getByTestId('setting-remove-ads'));
    await flush();
    await act(async () => chooseFakeStore('cancel'));
    await flush();
    expect(screen.getByTestId('setting-remove-ads').props.accessibilityLabel).toBe(
      `${REMOVE_ADS_LABEL}, $2.99`,
    );
  });
});

describe('Ad privacy choices (AC-12)', () => {
  it('shows only when Google requires it, and opens the form', async () => {
    const required = jest.spyOn(ads, 'useAdPrivacyRequired').mockReturnValue(false);
    const open = jest.spyOn(ads, 'openAdPrivacyForm').mockResolvedValue();
    const view = await renderSheet();
    expect(screen.queryByTestId('setting-ad-privacy')).toBeNull();
    required.mockReturnValue(true);
    await view.rerender(
      <>
        <SettingsScreen onClose={jest.fn()} onHowToPlay={jest.fn()} />
        <FakeStoreHost />
      </>,
    );
    await fireEvent.press(screen.getByRole('button', { name: AD_PRIVACY_LABEL }));
    expect(open).toHaveBeenCalledTimes(1);
  });
});
