// The legal pages (spec 0014 AC-6). Both URLs stay `null` until #19 publishes the real pages;
// a row shows only for an `https` URL. Pages open in an in app browser (Safari View Controller
// on iOS, Custom Tabs on Android), falling back to the system browser, and a failure of both is
// reported without ever throwing.

import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import { reportError } from './sentry';

export type LegalKind = 'privacy' | 'terms';

/** #19 sets these to the published pages. */
export const LEGAL_URLS: Record<LegalKind, string | null> = {
  privacy: null,
  terms: null,
};

/** True only for a URL that, trimmed, starts with `https://`. */
export function isLegalUrl(url: string | null | undefined): url is string {
  return typeof url === 'string' && url.trim().startsWith('https://');
}

/** Opens a legal page. Resolves once the browser closed or the fallback finished; never rejects. */
export async function openLegalPage(kind: LegalKind): Promise<void> {
  const url = LEGAL_URLS[kind];
  if (!isLegalUrl(url)) return;
  const target = url.trim();
  try {
    await WebBrowser.openBrowserAsync(target);
  } catch {
    try {
      await Linking.openURL(target);
    } catch (error) {
      reportError(error, { area: 'settings', action: 'legal' });
    }
  }
}
