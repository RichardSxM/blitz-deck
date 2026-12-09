// Spec 0018 AC-4, AC-6, AC-11, AC-15, AC-17: the results panel with the fake ads and store. The
// Rematch and Home exits play a due ad first; the reward offer doubles the award once and shows
// it appended; the Remove ads link shows only when leaving would play an ad. The pause menu and
// the error panel never go through the ad gate.
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { levelOf } from '@/match/progression';
import { initAds, resetAdsForTests } from '@/services/ads';
import { FAKE_CLOSE_DELAY_MS, FAKE_LOAD_MS, resetFakeAdsForTests } from '@/services/adsFake';
import { initPurchases, resetPurchasesForTests } from '@/services/purchases';
import { resetFakePurchasesForTests } from '@/services/purchasesFake';
import { adStore, defaultAds } from '@/stores/adStore';
import { initialMatchState, matchStore, type ResultSummary } from '@/stores/matchStore';
import { setKeyValueForTests } from '@/stores/persist';
import { profileStore, resetProfileForTests, type AwardResult } from '@/stores/profileStore';
import { defaultPurchase, purchaseStore } from '@/stores/purchaseStore';
import { FakeAdHost } from '@/ui/ads/FakeAdHost';
import { FakeStoreHost } from '@/ui/ads/FakeStoreHost';
import { REVEAL_MS } from '@/ui/progress/reveal';

import { doubleXpLabel, ResultPanel } from '../ResultPanel';
import { useAdGate } from '../useAdGate';

// Node types are kept out of the app typecheck, so the source read declares what it uses.
declare const __dirname: string;
const { readFileSync } = jest.requireActual<{
  readFileSync: (path: string, encoding: 'utf8') => string;
}>('fs');

const award: AwardResult = {
  lines: [{ key: 'finished', xp: 20 }],
  multiplier: 1,
  total: 20,
  xpBefore: 0,
  xpAfter: 20,
  levelBefore: 1,
  levelAfter: levelOf(20),
  unlocked: [],
};

function summary(over: Partial<ResultSummary> = {}): ResultSummary {
  return {
    rows: [{ seat: 0, name: 'You', place: 1, cardsLeft: 0 }],
    you: { cardsPlayed: 9, stacksPassed: 0, blitzMisses: 0 },
    longestChain: null,
    powersFired: null,
    slams: null,
    timeouts: null,
    blasts: null,
    matchTimeMs: 60_000,
    turnCount: 20,
    reason: 'out',
    youWon: true,
    award,
    bonusClaimed: false,
    ...over,
  };
}

/** The match screen's exits, as `MatchScreen` wires them. */
function Exits({ onRematch, onHome }: { onRematch: () => void; onHome: () => void }) {
  const gate = useAdGate();
  return (
    <>
      <ResultPanel
        onRematch={() => gate('rematch', onRematch)}
        onHome={() => gate('home', onHome)}
      />
      <FakeAdHost />
      <FakeStoreHost />
    </>
  );
}

async function flush(ms = 0) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

/** Starts the services: `sessions` before the launch adds one. */
async function startServices({ sessions = 1, adDue = true } = {}) {
  adStore.setState({ sessions, matchesSinceAd: adDue ? 2 : 0, lastAdAt: null });
  profileStore.getState().setMatchesForDev(adDue ? 3 : 1);
  profileStore.setState({ xp: 20 });
  initAds();
  initPurchases();
  await flush(FAKE_LOAD_MS);
}

async function openResult(result: ResultSummary = summary()) {
  await act(async () => matchStore.setState({ status: 'over', overlay: 'result', result }));
}

beforeEach(() => {
  jest.useFakeTimers({ now: 20_000_000 });
  setKeyValueForTests(null);
  resetProfileForTests();
  adStore.setState({ ...defaultAds });
  purchaseStore.setState({ ...defaultPurchase });
  resetAdsForTests();
  resetFakeAdsForTests();
  resetPurchasesForTests();
  resetFakePurchasesForTests();
  matchStore.setState(initialMatchState, true);
});

afterEach(() => {
  resetAdsForTests();
  resetFakeAdsForTests();
  resetPurchasesForTests();
  resetFakePurchasesForTests();
  jest.useRealTimers();
});

describe('the exits (AC-4)', () => {
  it('Home plays the due ad first and goes home when it closes', async () => {
    await startServices();
    await openResult();
    const onHome = jest.fn();
    await render(<Exits onRematch={jest.fn()} onHome={onHome} />);
    await fireEvent.press(screen.getByTestId('home-button'));
    await flush();
    expect(screen.getByTestId('fake-ad')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('home-button'));
    expect(onHome).not.toHaveBeenCalled();
    await flush(FAKE_CLOSE_DELAY_MS);
    await fireEvent.press(screen.getByTestId('fake-ad-close'));
    await flush();
    expect(onHome).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('fake-ad')).toBeNull();
  });

  it('Rematch runs at once when no ad is due', async () => {
    await startServices({ adDue: false });
    await openResult();
    const onRematch = jest.fn();
    await render(<Exits onRematch={onRematch} onHome={jest.fn()} />);
    await fireEvent.press(screen.getByTestId('rematch-button'));
    expect(onRematch).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('fake-ad')).toBeNull();
  });

  it('the pause menu and the error panel never go through the ad gate (AC-15)', () => {
    const source = readFileSync(`${__dirname}/../MatchScreen.tsx`, 'utf8');
    expect(source.match(/adGate\(/g)).toHaveLength(2);
    expect(source).toMatch(/onQuit=\{onHome\}/);
    expect(source).toMatch(/onNewMatch=\{\(\) => runner\.restart\(\)\}/);
  });
});

describe('the reward offer (AC-6)', () => {
  it('doubles the award once, appends it, and no forced ad follows', async () => {
    await startServices();
    await openResult();
    const onHome = jest.fn();
    await render(<Exits onRematch={jest.fn()} onHome={onHome} />);
    const offer = screen.getByTestId('result-double-xp');
    expect(screen.getByRole('button', { name: 'Watch an ad: double XP, +20' })).toBe(offer);
    expect(doubleXpLabel(20)).toBe('Watch an ad: double XP, +20');
    await fireEvent.press(offer);
    await flush();
    expect(screen.getByTestId('fake-ad-reward')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fake-ad-reward'));
    await flush();
    expect(profileStore.getState().xp).toBe(40);
    expect(matchStore.getState().result).toMatchObject({
      bonusClaimed: true,
      award: { total: 40 },
    });
    expect(screen.queryByTestId('result-double-xp')).toBeNull();
    await flush(REVEAL_MS.lead + REVEAL_MS.line + REVEAL_MS.total);
    expect(screen.getByTestId('xp-line-adBonus')).toBeTruthy();
    expect(screen.getByTestId('xp-line-finished')).toBeTruthy();
    // The reward ad reset the pacing: Home leaves at once.
    await fireEvent.press(screen.getByTestId('home-button'));
    expect(onHome).toHaveBeenCalledTimes(1);
  });

  it('closing early grants nothing and keeps the offer once reloaded', async () => {
    await startServices();
    await openResult();
    await render(<Exits onRematch={jest.fn()} onHome={jest.fn()} />);
    await fireEvent.press(screen.getByTestId('result-double-xp'));
    await flush(FAKE_CLOSE_DELAY_MS);
    await fireEvent.press(screen.getByTestId('fake-ad-close'));
    await flush(FAKE_LOAD_MS);
    expect(profileStore.getState().xp).toBe(20);
    expect(matchStore.getState().result!.bonusClaimed).toBe(false);
    expect(screen.getByTestId('result-double-xp')).toBeTruthy();
  });

  it.each<[string, () => Promise<void>]>([
    ['session 1', () => startServices({ sessions: 0 })],
    [
      'no award',
      async () => {
        await startServices();
        await openResult(summary({ award: null }));
      },
    ],
    [
      'an award of 0',
      async () => {
        await startServices();
        await openResult(summary({ award: { ...award, total: 0 } }));
      },
    ],
    [
      'a claimed bonus',
      async () => {
        await startServices();
        await openResult(summary({ bonusClaimed: true }));
      },
    ],
  ])('is not offered with %s', async (_name, setup) => {
    await setup();
    if (!matchStore.getState().result) await openResult();
    await render(<Exits onRematch={jest.fn()} onHome={jest.fn()} />);
    expect(screen.queryByTestId('result-double-xp')).toBeNull();
  });
});

describe('the Remove ads link (AC-11)', () => {
  it('shows when leaving would play an ad, buys, then hides at once', async () => {
    await startServices();
    await openResult();
    await render(<Exits onRematch={jest.fn()} onHome={jest.fn()} />);
    await fireEvent.press(screen.getByTestId('result-remove-ads'));
    await flush();
    await fireEvent.press(screen.getByTestId('fake-store-buy'));
    await flush();
    expect(purchaseStore.getState().adsRemoved).toBe(true);
    expect(screen.queryByTestId('result-remove-ads')).toBeNull();
  });

  it('is not there when no ad is due', async () => {
    await startServices({ adDue: false });
    await openResult();
    await render(<Exits onRematch={jest.fn()} onHome={jest.fn()} />);
    expect(screen.queryByTestId('result-remove-ads')).toBeNull();
  });
});
