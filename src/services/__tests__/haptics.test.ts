// Spec 0012 AC-6: seven levels per platform, the strength gap, and the haptics toggle.
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

import { haptic, HAPTIC_LEVELS, resetHapticsForTests, type HapticLevel } from '../haptics';
import { settingsStore } from '@/stores/settingsStore';

jest.mock('expo-haptics', () => {
  const actual = jest.requireActual('expo-haptics');
  return {
    ...actual,
    selectionAsync: jest.fn(() => Promise.resolve()),
    impactAsync: jest.fn(() => Promise.resolve()),
    notificationAsync: jest.fn(() => Promise.resolve()),
    performAndroidHapticsAsync: jest.fn(() => Promise.resolve()),
  };
});

const mocked = Haptics as jest.Mocked<typeof Haptics>;
const originalOS = Platform.OS;

function setOS(os: 'ios' | 'android') {
  Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
}

beforeEach(() => {
  jest.clearAllMocks();
  resetHapticsForTests();
  settingsStore.setState({ hapticsOn: true });
});

afterAll(() => setOS(originalOS as 'ios' | 'android'));

describe('haptic levels on iOS', () => {
  beforeEach(() => setOS('ios'));

  it.each<[HapticLevel, () => void]>([
    ['tick', () => expect(mocked.selectionAsync).toHaveBeenCalled()],
    ['light', () => expect(mocked.impactAsync).toHaveBeenCalledWith('light')],
    ['medium', () => expect(mocked.impactAsync).toHaveBeenCalledWith('medium')],
    ['heavy', () => expect(mocked.impactAsync).toHaveBeenCalledWith('heavy')],
    ['success', () => expect(mocked.notificationAsync).toHaveBeenCalledWith('success')],
    ['warning', () => expect(mocked.notificationAsync).toHaveBeenCalledWith('warning')],
    ['error', () => expect(mocked.notificationAsync).toHaveBeenCalledWith('error')],
  ])('%s maps to its iOS call', (level, check) => {
    haptic(level, 0);
    check();
  });
});

describe('haptic levels on Android', () => {
  beforeEach(() => setOS('android'));

  it.each<[HapticLevel, Haptics.AndroidHaptics]>([
    ['tick', Haptics.AndroidHaptics.Clock_Tick],
    ['light', Haptics.AndroidHaptics.Keyboard_Tap],
    ['medium', Haptics.AndroidHaptics.Virtual_Key],
    ['heavy', Haptics.AndroidHaptics.Long_Press],
    ['success', Haptics.AndroidHaptics.Confirm],
    ['warning', Haptics.AndroidHaptics.Reject],
    ['error', Haptics.AndroidHaptics.Reject],
  ])('%s maps to %s', (level, type) => {
    haptic(level, 0);
    expect(mocked.performAndroidHapticsAsync).toHaveBeenCalledWith(type);
  });
});

describe('the haptic gap', () => {
  beforeEach(() => setOS('ios'));

  const total = () =>
    mocked.selectionAsync.mock.calls.length +
    mocked.impactAsync.mock.calls.length +
    mocked.notificationAsync.mock.calls.length;

  it('drops a weaker or equal haptic within 60 ms', () => {
    haptic('medium', 0);
    haptic('light', 30);
    haptic('medium', 59);
    expect(total()).toBe(1);
  });

  it('fires a stronger one at once', () => {
    haptic('light', 0);
    haptic('heavy', 10);
    expect(total()).toBe(2);
    expect(mocked.impactAsync).toHaveBeenLastCalledWith('heavy');
  });

  it('follows the strength order tick < light < medium < success < warning < error < heavy', () => {
    const order: HapticLevel[] = [
      'tick',
      'light',
      'medium',
      'success',
      'warning',
      'error',
      'heavy',
    ];
    order.forEach((level, i) => haptic(level, i));
    expect(total()).toBe(order.length);
    expect(HAPTIC_LEVELS.sort()).toEqual([...order].sort());
  });

  it('fires anything again after the gap', () => {
    haptic('heavy', 0);
    haptic('tick', 60);
    expect(total()).toBe(2);
  });
});

describe('the haptics toggle', () => {
  it('makes every call a no-op when off', () => {
    setOS('ios');
    settingsStore.setState({ hapticsOn: false });
    HAPTIC_LEVELS.forEach((level, i) => haptic(level, i * 100));
    expect(mocked.selectionAsync).not.toHaveBeenCalled();
    expect(mocked.impactAsync).not.toHaveBeenCalled();
    expect(mocked.notificationAsync).not.toHaveBeenCalled();
  });

  it('swallows a platform error', async () => {
    setOS('ios');
    mocked.impactAsync.mockRejectedValueOnce(new Error('no engine'));
    expect(() => haptic('heavy', 0)).not.toThrow();
    await Promise.resolve();
  });
});
