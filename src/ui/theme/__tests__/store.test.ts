// The session flag store (fonts, glow sprites, effects tier): readers hear real changes only.
import { createStore } from '@/ui/theme';

describe('createStore', () => {
  it('starts at its initial value', () => {
    expect(createStore('high').get()).toBe('high');
  });

  it('notifies subscribers when the value changes', () => {
    const store = createStore(0);
    const listener = jest.fn();
    store.subscribe(listener);

    store.set(1);

    expect(store.get()).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('stays quiet when set to the same value', () => {
    const store = createStore('ready');
    const listener = jest.fn();
    store.subscribe(listener);

    store.set('ready');

    expect(listener).not.toHaveBeenCalled();
  });

  it('stops notifying after unsubscribe', () => {
    const store = createStore(0);
    const listener = jest.fn();
    const unsubscribe = store.subscribe(listener);

    unsubscribe();
    store.set(1);

    expect(listener).not.toHaveBeenCalled();
  });

  it('reset restores the initial value and notifies', () => {
    const store = createStore('high');
    store.set('low');
    const listener = jest.fn();
    store.subscribe(listener);

    store.reset();

    expect(store.get()).toBe('high');
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
