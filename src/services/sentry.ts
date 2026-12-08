import * as Sentry from '@sentry/react-native';
import Constants from 'expo-constants';

/**
 * Crash reporting, set up per spec 0001 (Quality row):
 * one DSN per variant (from app.config.ts `extra.sentryDsn`),
 * tracing and session replay OFF so it costs no frame time.
 * Spec 0017 AC-5: on by default, with an off switch (`privacyStore.crashReports`). Off at launch,
 * Sentry never starts. While running, a `beforeSend` gate drops every event whenever the switch
 * is off, so it works at once both ways without closing and starting Sentry again.
 */
const extra = Constants.expoConfig?.extra;
const dsn: string | undefined = typeof extra?.sentryDsn === 'string' ? extra.sentryDsn : undefined;
const variant = String(extra?.appVariant ?? 'development');

// Dev builds running Metro symbolicate locally; keep that noise out of the dashboard.
export const sentryEnabled = Boolean(dsn) && (!__DEV__ || variant !== 'development');

type PrivacyModule = typeof import('@/stores/privacyStore');

/**
 * The crash switch, read on every call. A lazy `require`, never a top level import:
 * `privacyStore` imports `persist.ts`, which imports this file (an import cycle). Reading it at
 * module load is safe because `kvStorage` is synchronous, so the store has its saved value.
 * Any fault reads as on, the default.
 */
function crashReportsOn(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- breaks the import cycle, see above.
    const { privacyStore } = require('@/stores/privacyStore') as PrivacyModule;
    return privacyStore.getState().crashReports;
  } catch {
    return true;
  }
}

let started = false;

/** Drops every event while crash reports are off (AC-5). */
export function crashGate<T>(event: T): T | null {
  return crashReportsOn() ? event : null;
}

export function initSentry(): void {
  if (started || !dsn || !sentryEnabled || !crashReportsOn()) return;
  try {
    Sentry.init({
      dsn,
      environment: variant,
      // No performance tracing, no profiling, no session replay.
      tracesSampleRate: 0,
      replaysSessionSampleRate: 0,
      replaysOnErrorSampleRate: 0,
      sendDefaultPii: false,
      beforeSend: crashGate,
    });
    started = true;
  } catch (error) {
    if (__DEV__) console.warn('[sentry] init failed', error);
  }
}

/**
 * The Settings crash switch (AC-5): writes the record, which the gate follows at once. Turning it
 * on when Sentry never started this launch (it was off at launch) starts it now. Never throws.
 */
export function setCrashReportsEnabled(on: boolean): void {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- breaks the import cycle, see crashReportsOn.
    const { privacyStore } = require('@/stores/privacyStore') as PrivacyModule;
    privacyStore.getState().setCrashReports(on);
  } catch (error) {
    if (__DEV__) console.warn('[sentry] crash switch failed', error);
    return;
  }
  if (on) initSentry();
}

/** Test only: forget that Sentry started. */
export function resetSentryForTests(): void {
  started = false;
}

/** Wraps the root component so native crashes and JS errors are captured. */
export const withSentry = Sentry.wrap;

/** Reports a handled failure (a font or glow sprite that failed to load) with small tags. */
export function reportError(error: unknown, tags: Record<string, string>): void {
  const err = error instanceof Error ? error : new Error(String(error));
  Sentry.captureException(err, { tags });
  if (__DEV__) console.warn(`[${Object.values(tags).join('/')}]`, err.message);
}

/**
 * A match breaking error (spec 0004, AC-14): the seed, setup and engine version as context,
 * the full move list as a JSON attachment, so the match replays exactly.
 */
export function reportMatchError(
  error: Error,
  match: { where: string; seed: number; setup: unknown; engineVersion: number; moves: unknown[] },
): void {
  Sentry.captureException(error, {
    captureContext: {
      tags: { area: 'match', where: match.where },
      contexts: {
        match: {
          seed: match.seed,
          setup: JSON.stringify(match.setup),
          engineVersion: match.engineVersion,
          moveCount: match.moves.length,
        },
      },
    },
    attachments: [
      {
        filename: `match-${match.seed}-moves.json`,
        data: JSON.stringify(match.moves),
        contentType: 'application/json',
      },
    ],
  });
  if (__DEV__) console.warn(`[match/${match.where}]`, error.message, `seed ${match.seed}`);
}

/** Leaves a breadcrumb, so a later crash report shows what happened before it. */
export function addBreadcrumb(category: string, message: string, data?: Record<string, unknown>) {
  Sentry.addBreadcrumb({ category, message, data, level: 'info' });
}

/** Sends a short warning message (spec 0012 AC-15: `audio.unavailable`, once a session). */
export function captureWarning(message: string): void {
  Sentry.captureMessage(message, 'warning');
  if (__DEV__) console.warn(`[warning] ${message}`);
}

/** Sends a handled test error. Used by the scaffold check (spec 0001, "Scaffold must prove"). */
export function sendTestError(): string | undefined {
  return Sentry.captureException(new Error('Blitz Deck scaffold test error'));
}

/** Throws an unhandled error to prove crash capture with a readable stack trace. */
export function throwTestCrash(): never {
  throw new Error('Blitz Deck scaffold test crash');
}
