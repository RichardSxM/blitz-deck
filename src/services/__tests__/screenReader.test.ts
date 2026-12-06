// Spec 0010 AC-7: the cached screen reader flag behind the relaxed clock.
import { AccessibilityInfo } from 'react-native';

type Service = typeof import('../screenReader');

/** A fresh copy of the service (its flag is module state), with the native answer held back. */
function setup() {
  let answer!: (on: boolean) => void;
  jest
    .spyOn(AccessibilityInfo, 'isScreenReaderEnabled')
    .mockReturnValue(new Promise<boolean>((resolve) => (answer = resolve)));
  let changed!: (on: boolean) => void;
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation(((
    _event: string,
    fn: (on: boolean) => void,
  ) => {
    changed = fn;
    return { remove: () => undefined };
  }) as unknown as typeof AccessibilityInfo.addEventListener);
  let service!: Service;
  jest.isolateModules(() => {
    service = jest.requireActual<Service>('../screenReader');
  });
  service.watchScreenReader();
  return { service, answer: (on: boolean) => answer(on), changed: (on: boolean) => changed(on) };
}

const flush = () => new Promise<void>((resolve) => setImmediate(() => resolve()));

afterEach(() => jest.restoreAllMocks());

describe('the screen reader flag', () => {
  it('takes the first answer', async () => {
    const { service, answer } = setup();
    answer(true);
    await flush();
    expect(service.screenReaderOn()).toBe(true);
  });

  it('keeps a change that lands before the first answer', async () => {
    const { service, answer, changed } = setup();
    changed(true);
    answer(false); // the older answer, asked before the change
    await flush();
    expect(service.screenReaderOn()).toBe(true);
  });

  it('settles once known, from the answer or from a change', async () => {
    const a = setup();
    const known = jest.fn();
    void a.service.screenReaderKnown().then(known);
    await flush();
    expect(known).not.toHaveBeenCalled();
    a.answer(false);
    await flush();
    expect(known).toHaveBeenCalledTimes(1);

    const b = setup();
    const known2 = jest.fn();
    void b.service.screenReaderKnown().then(known2);
    b.changed(true);
    await flush();
    expect(known2).toHaveBeenCalledTimes(1);
  });

  it('settles even when the native call fails', async () => {
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockRejectedValue(new Error('no'));
    jest
      .spyOn(AccessibilityInfo, 'addEventListener')
      .mockReturnValue({ remove: () => undefined } as ReturnType<
        typeof AccessibilityInfo.addEventListener
      >);
    let service!: Service;
    jest.isolateModules(() => {
      service = jest.requireActual<Service>('../screenReader');
    });
    service.watchScreenReader();
    const known = jest.fn();
    void service.screenReaderKnown().then(known);
    await flush();
    expect(known).toHaveBeenCalledTimes(1);
    expect(service.screenReaderOn()).toBe(false);
  });
});

describe('onScreenReaderChange (spec 0012 AC-13)', () => {
  it('waits for the first answer, then fans out each real change', async () => {
    const { service, answer, changed } = setup();
    const seen: boolean[] = [];
    service.onScreenReaderChange((on) => seen.push(on));
    expect(seen).toEqual([]);
    answer(false);
    await flush();
    changed(true);
    changed(true); // no change, no call
    changed(false);
    expect(seen).toEqual([false, true, false]);
  });

  it('calls a late listener at once with the known value, and unsubscribes', async () => {
    const { service, answer, changed } = setup();
    answer(true);
    await flush();
    const fn = jest.fn();
    const off = service.onScreenReaderChange(fn);
    expect(fn).toHaveBeenCalledWith(true);
    off();
    changed(false);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('announce (spec 0013 AC-16)', () => {
  it('speaks the line while a screen reader is on', async () => {
    const speak = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockReturnValue();
    speak.mockClear();
    const { service, answer } = setup();
    answer(true);
    await flush();

    service.announce('Tap the deck.');

    expect(speak).toHaveBeenCalledWith('Tap the deck.');
  });

  it('stays quiet before the first answer and with the screen reader off', async () => {
    const speak = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockReturnValue();
    speak.mockClear();
    const { service, answer } = setup();

    service.announce('Too early.');
    answer(false);
    await flush();
    service.announce('Nobody hears this.');

    expect(speak).not.toHaveBeenCalled();
  });

  it('skips empty text even with the screen reader on', async () => {
    const speak = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockReturnValue();
    speak.mockClear();
    const { service, answer } = setup();
    answer(true);
    await flush();

    service.announce('');

    expect(speak).not.toHaveBeenCalled();
  });
});
