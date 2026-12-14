// When Home presents the consent card (spec 0017 AC-1). A module level flag, set before the push,
// means the focus that follows closing the card never pushes it again in this app run.

import { needsConsent } from '@/services/analytics';
import { reportError } from '@/services/sentry';

let consentPresented = false;

/**
 * Called from Home's focus effect after it cleared its own guard. Pushes `/consent` once when
 * the record needs an answer, holding Home's guard so nothing else opens in the gap. A failed
 * push clears both and reports. Returns true when it pushed.
 */
export function presentConsentIfNeeded(guard: { current: boolean }, push: () => void): boolean {
  if (consentPresented || !needsConsent()) return false;
  consentPresented = true;
  guard.current = true;
  try {
    push();
    return true;
  } catch (error) {
    consentPresented = false;
    guard.current = false;
    reportError(error, { area: 'home', action: 'consent' });
    return false;
  }
}

/** Test only: forget that the card was presented this run. */
export function resetConsentPresentedForTests(): void {
  consentPresented = false;
}
