// Spec 0017 AC-13, against the real PostHog SDK (only `fetch` is faked): an event captured before
// a "no" is never sent after a later yes. `reset()` keeps the queue (SDK 5.0.2), so the service
// empties it; the queue is exactly what the next flush sends.

import { PostHogPersistedProperty } from 'posthog-react-native';

import { setKeyValueForTests } from '@/stores/persist';
import { defaultPrivacy, privacyStore } from '@/stores/privacyStore';

import { answerAnalytics, clientForTests, resetAnalyticsForTests, track } from '../analytics';

interface Queued {
  message: { event: string; distinct_id: string };
}

/** The event names waiting in the live client's queue. */
function queued(): { events: string[]; ids: string[] } {
  const queue =
    clientForTests()?.getPersistedProperty<Queued[]>(PostHogPersistedProperty.Queue) ?? [];
  return {
    events: queue.map((q) => q.message.event),
    ids: queue.map((q) => q.message.distinct_id),
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

beforeEach(() => {
  // No network: every request "succeeds" and nothing leaves the test.
  globalThis.fetch = jest.fn(() =>
    Promise.resolve({
      status: 200,
      text: () => Promise.resolve('{}'),
      json: () => Promise.resolve({}),
    }),
  ) as unknown as typeof fetch;
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  const map = new Map<string, string>();
  setKeyValueForTests({
    getString: (k) => map.get(k),
    set: (k, v) => void map.set(k, v),
    remove: (k) => map.delete(k),
  });
  privacyStore.setState({ ...defaultPrivacy });
  resetAnalyticsForTests({ key: 'phc_test', sending: true });
});
afterEach(async () => {
  // Stop the SDK's flush timer and app state listener while the test environment still exists.
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  await clientForTests()?.shutdown(1000);
  jest.restoreAllMocks();
});

it('drops events queued before a no, and a later yes queues only new events under a new ID', async () => {
  await answerAnalytics(true);
  track({ name: 'character_picker_opened' });
  await settle();
  const before = queued();
  expect(before.events).toContain('character_picker_opened');

  await answerAnalytics(false);
  await settle();
  expect(queued().events).toEqual([]);

  await answerAnalytics(true);
  track({ name: 'character_picked', props: { character: 'ember' } });
  await settle();
  const after = queued();
  expect(after.events).toContain('character_picked');
  expect(after.events).not.toContain('character_picker_opened');
  // A fresh, unlinked ID (AC-13).
  for (const id of after.ids) expect(before.ids).not.toContain(id);
});

it('captures nothing while opted out', async () => {
  await answerAnalytics(true);
  await answerAnalytics(false);
  track({ name: 'character_picker_opened' }); // the gate drops it
  clientForTests()?.capture('match_started'); // even a direct capture is dropped by the SDK
  await settle();
  expect(queued().events).toEqual([]);
});
