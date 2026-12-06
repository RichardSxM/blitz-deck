// Spec 0012 AC-1 and spec 0014 AC-4, AC-8: a storage fault never reaches the caller. A toggle
// or a chip tap still changes the store when MMKV throws; the value just is not saved, and each
// kind of fault leaves one breadcrumb.
import { addBreadcrumb } from '@/services/sentry';

import { kvStorage, setKeyValueForTests } from '../persist';
import { defaultAudioPrefs, settingsStore } from '../settingsStore';

jest.mock('@/services/sentry', () => ({ addBreadcrumb: jest.fn() }));

const crumb = jest.mocked(addBreadcrumb);

function brokenStore() {
  return {
    getString: jest.fn((): string | undefined => {
      throw new Error('read fault');
    }),
    set: jest.fn((): void => {
      throw new Error('disk full');
    }),
    remove: jest.fn((): boolean => {
      throw new Error('remove fault');
    }),
  };
}

beforeEach(() => {
  crumb.mockClear();
});

afterEach(() => {
  setKeyValueForTests(null);
});

describe('kvStorage over a store that throws', () => {
  it('reads null instead of throwing', () => {
    setKeyValueForTests(brokenStore());
    expect(kvStorage.getItem('prefs.audio')).toBeNull();
  });

  it('drops a write and a remove instead of throwing', () => {
    setKeyValueForTests(brokenStore());
    expect(() => kvStorage.setItem('prefs.audio', '{}')).not.toThrow();
    expect(() => kvStorage.removeItem('prefs.audio')).not.toThrow();
  });

  it('leaves one breadcrumb per kind of fault, however many times it fails', () => {
    setKeyValueForTests(brokenStore());
    kvStorage.setItem('a', '1');
    kvStorage.setItem('b', '2');
    kvStorage.getItem('a');

    const messages = crumb.mock.calls.map(([, message]) => message);
    expect(messages).toEqual(['write failed', 'read failed']);
    expect(crumb).toHaveBeenCalledWith('persist', 'write failed', {
      key: 'a',
      error: 'Error: disk full',
    });
  });

  it('still changes a setting when its save fails (a toggle tap never throws)', () => {
    setKeyValueForTests(brokenStore());
    settingsStore.setState(defaultAudioPrefs);

    expect(() => settingsStore.getState().setSoundOn(false)).not.toThrow();
    expect(settingsStore.getState().soundOn).toBe(false);
  });
});
