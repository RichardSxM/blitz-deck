// Spec 0014 AC-6: a legal row shows only for an `https` URL; the page opens in the in app
// browser, falls back to the system browser, and a failure of both is reported once without
// throwing.
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import { reportError } from '../sentry';
import { isLegalUrl, LEGAL_URLS, openLegalPage } from '../legal';

jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));
jest.mock('expo-linking', () => ({ openURL: jest.fn() }));
jest.mock('../sentry', () => ({ reportError: jest.fn() }));

const openBrowser = jest.mocked(WebBrowser.openBrowserAsync);
const openURL = jest.mocked(Linking.openURL);

beforeEach(() => {
  jest.clearAllMocks();
  LEGAL_URLS.privacy = null;
  LEGAL_URLS.terms = null;
});

describe('isLegalUrl', () => {
  it.each([
    ['https://example.com/privacy', true],
    ['  https://example.com/terms  ', true],
    ['http://example.com/privacy', false],
    ['example.com', false],
    ['', false],
    ['   ', false],
    [null, false],
    [undefined, false],
  ])('%p → %p', (url, expected) => {
    expect(isLegalUrl(url)).toBe(expected);
  });
});

describe('LEGAL_URLS', () => {
  it('ships both as null until #19 sets them', () => {
    jest.isolateModules(() => {
      const legal = jest.requireActual<typeof import('../legal')>('../legal');
      expect(legal.LEGAL_URLS).toEqual({ privacy: null, terms: null });
    });
  });
});

describe('openLegalPage', () => {
  it('does nothing while the URL is not set', async () => {
    await openLegalPage('privacy');
    expect(openBrowser).not.toHaveBeenCalled();
    expect(openURL).not.toHaveBeenCalled();
  });

  it('opens the trimmed URL in the in app browser', async () => {
    LEGAL_URLS.terms = ' https://example.com/terms ';
    openBrowser.mockResolvedValueOnce({ type: 'dismiss' } as Awaited<
      ReturnType<typeof WebBrowser.openBrowserAsync>
    >);
    await openLegalPage('terms');
    expect(openBrowser).toHaveBeenCalledWith('https://example.com/terms');
    expect(openURL).not.toHaveBeenCalled();
  });

  it('falls back to the system browser when the in app browser throws', async () => {
    LEGAL_URLS.privacy = 'https://example.com/privacy';
    openBrowser.mockRejectedValueOnce(new Error('no browser'));
    openURL.mockResolvedValueOnce(true);
    await openLegalPage('privacy');
    expect(openURL).toHaveBeenCalledWith('https://example.com/privacy');
    expect(reportError).not.toHaveBeenCalled();
  });

  it('reports once and resolves when both fail', async () => {
    LEGAL_URLS.privacy = 'https://example.com/privacy';
    const error = new Error('no handler');
    openBrowser.mockRejectedValueOnce(new Error('no browser'));
    openURL.mockRejectedValueOnce(error);
    await expect(openLegalPage('privacy')).resolves.toBeUndefined();
    expect(reportError).toHaveBeenCalledTimes(1);
    expect(reportError).toHaveBeenCalledWith(error, { area: 'settings', action: 'legal' });
  });
});
