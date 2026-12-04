// The press flare shared by Button and the home choice chips (spec 0003 AC-6, spec 0006 AC-2):
// `held` follows the lit state, `pressed` follows the finger, and the frame draws the stronger.
import { act, renderHook } from '@testing-library/react-native';

import { flareLevel, usePressFlare } from '@/ui/pressFlare';

function level(value: number) {
  return { get: () => value } as unknown as Parameters<typeof flareLevel>[0]['pressed'];
}

describe('usePressFlare', () => {
  it('starts held at 1 when the control is already selected (covers: AC-2)', async () => {
    const { result } = await renderHook(() => usePressFlare(true));

    expect(result.current.held.get()).toBe(1);
    expect(result.current.pressed.get()).toBe(0);
  });

  it('starts held at 0 when the control is not selected', async () => {
    const { result } = await renderHook(() => usePressFlare(false));

    expect(result.current.held.get()).toBe(0);
  });

  it('moves held with the selected state as it changes (covers: AC-2)', async () => {
    const { result, rerender } = await renderHook(
      ({ selected }: { selected: boolean }) => usePressFlare(selected),
      { initialProps: { selected: false } },
    );

    await rerender({ selected: true });
    expect(result.current.held.get()).toBe(1);

    await rerender({ selected: false });
    expect(result.current.held.get()).toBe(0);
  });

  it('flares on press in and settles on press out', async () => {
    const { result } = await renderHook(() => usePressFlare(false));

    await act(async () => result.current.onPressIn());
    expect(result.current.pressed.get()).toBe(1);

    await act(async () => result.current.onPressOut());
    expect(result.current.pressed.get()).toBe(0);
  });

  it('ignores presses when disabled, as chips are under Reduce Motion', async () => {
    const { result } = await renderHook(() => usePressFlare(false, false));

    await act(async () => result.current.onPressIn());

    expect(result.current.pressed.get()).toBe(0);
  });

  it('still follows the selected state when presses are disabled', async () => {
    const { result, rerender } = await renderHook(
      ({ selected }: { selected: boolean }) => usePressFlare(selected, false),
      { initialProps: { selected: false } },
    );

    await rerender({ selected: true });

    expect(result.current.held.get()).toBe(1);
  });
});

describe('flareLevel', () => {
  it.each([
    [0, 0, 0],
    [1, 0, 1],
    [0, 1, 1],
    [0.3, 0.7, 0.7],
    [0.9, 0.2, 0.9],
  ])('draws pressed %p and held %p at %p', (pressed, held, expected) => {
    expect(flareLevel({ pressed: level(pressed), held: level(held) })).toBe(expected);
  });
});
