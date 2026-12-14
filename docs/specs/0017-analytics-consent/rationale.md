# 0017. Analytics and consent: rationale

## Context

> ⚠️ Premise note: spec 0001 handed "consent gating (UMP/ATT)" to #17. UMP (Google's consent form for ads in the EU) and ATT (Apple's prompt to track across apps) exist for advertising, and #17 has no ads and no advertising ID. Building them here would add a Google SDK and an Apple prompt that serve no purpose until #18, and an ATT prompt with nothing to track can get the app rejected. The right framing is that #17 owns consent for analytics and crash reports, and #18 owns UMP and ATT on top of the versioned consent record built here.

Blitz Deck has crash reporting (Sentry, spec 0001) but no way to see how it's played. Specs 0013 and 0015 left hooks for tutorial and progression events. The scope's done bar for #17 asks for key events in a dashboard, readable crash traces, and tracking that respects consent.

Forces:
- **Law.** A random install ID counts as personal data under GDPR, and storing or reading it on the device for analytics needs prior consent under ePrivacy. There's no region detection in the app, and guessing a region from the locale is unreliable. The audience is 13 and up, so COPPA doesn't apply.
- **Money.** Free tiers only, and no billed services.
- **Machine.** There's no new Mac, so dev builds and Maestro wait for spec 0016. Only Expo Go on the iPhone can check device behaviour now.
- **Questions.** Retention, match balance, twist usage, and the tutorial and progression funnels. These need retention cohorts, funnels and breakdowns, not just event counts.
- **Architecture.** Native SDKs are wrapped in `src/services/`, the engine stays pure, and per frame work stays in worklets (`AGENTS.md`).

Not deciding means launching blind on balance and onboarding, and leaving #19's privacy disclosures nothing to describe.

## Options considered

### Option 1: PostHog, opted out until a yes (chosen)

`posthog-react-native` against PostHog Cloud EU, starting opted out, with one summary event per match.
**Pros**: about 1M free events a month; retention, funnels and breakdowns built in; EU hosting; a JS SDK with Expo peers that Expo Go already ships, so it can be checked on the iPhone now; an official MCP for building and reading dashboards.
**Cons**: one more vendor; four native peer modules change the dev build fingerprint; the free tier is shared across projects.

### Option 2: Expo Observe

`expo-observe` `logEvent`, reusing the Expo account, plus free startup and route timing.
**Pros**: no new vendor; performance metrics come along for free; the same `eas` CLI.
**Cons**: 100k free events a month (about a tenth); the dashboard lists events and counts with no retention or funnel views, so win rates and drop off mean CLI exports and hand analysis; not in Expo Go, so nothing can be checked until a dev build exists.

### Option 3: Firebase Analytics

Google Analytics for Firebase through `@react-native-firebase`.
**Pros**: free with no event cap; funnels; pairs with AdMob if #18 picks it.
**Cons**: a heavy native SDK with config files and a dev build only; data goes to Google; heavier privacy disclosures; its consent mode is tuned for ads, not this simple yes or no.

### Option 4: Aptabase

A small privacy first analytics tool with an Expo SDK.
**Pros**: tiny, simple, privacy first.
**Cons**: a small free tier; no real funnels or retention cohorts, so two of the four questions go unanswered.

## Rationale

The questions decide it. Retention cohorts and a tutorial funnel are first class in PostHog and missing from Observe and Aptabase, and the summary per match design keeps volume around 10 to 20 events a session, far inside PostHog's free million. Firebase answers the questions too, but its weight, Google data flow and dev build only setup are the wrong trade while builds are blocked on a Mac. PostHog running in Expo Go means most of this feature can be proven on the iPhone today. Observe stays a good later add for startup performance, a separate concern.

Opt in for everyone is the only design that's legal everywhere with no region detection. Its cost is a smaller sample, which matters less for trends than a legal risk does for a solo publisher. Crash reports are treated as diagnostics, a legitimate interest, because they carry no personal data (`sendDefaultPii: false`). They stay on with an off switch, since losing crash reports from everyone who declines analytics would hide the very bugs that matter most. A versioned consent record and a fresh ID on withdrawal go beyond the minimum, but they cost a field and one `reset()` call, and they give #18 a clean way to ask again.

The SDK is opted out by default and gated a second time in the service, so a single bug can't leak events. Everything goes through one typed service, which follows the project's existing rule that native SDKs are wrapped in `src/services/`, and lint enforces it the same way engine purity is enforced.
