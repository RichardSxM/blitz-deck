import * as Sentry from '@sentry/react-native';
import Constants from 'expo-constants';

/**
 * Crash reporting, set up per spec 0001 (Quality row):
 * one DSN per variant (from app.config.ts `extra.sentryDsn`),
 * tracing and session replay OFF so it costs no frame time.
 * Consent gating (UMP/ATT) is owned by feature #17.
 */
const extra = Constants.expoConfig?.extra;
const dsn: string | undefined = typeof extra?.sentryDsn === 'string' ? extra.sentryDsn : undefined;
const variant = String(extra?.appVariant ?? 'development');

// Dev builds running Metro symbolicate locally; keep that noise out of the dashboard.
export const sentryEnabled = Boolean(dsn) && (!__DEV__ || variant !== 'development');

export function initSentry(): void {
  if (!dsn || !sentryEnabled) return;
  Sentry.init({
    dsn,
    environment: variant,
    // No performance tracing, no profiling, no session replay.
    tracesSampleRate: 0,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
    sendDefaultPii: false,
  });
}

/** Wraps the root component so native crashes and JS errors are captured. */
export const withSentry = Sentry.wrap;

/** Sends a handled test error. Used by the scaffold check (spec 0001, "Scaffold must prove"). */
export function sendTestError(): string | undefined {
  return Sentry.captureException(new Error('Blitz Deck scaffold test error'));
}

/** Throws an unhandled error to prove crash capture with a readable stack trace. */
export function throwTestCrash(): never {
  throw new Error('Blitz Deck scaffold test crash');
}
