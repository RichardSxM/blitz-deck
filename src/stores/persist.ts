// Key value storage for persisted stores (spec 0012, AC-1): MMKV on dev and production builds,
// memory in Expo Go. MMKV loads through a lazy `require` inside try/catch on first use, so a
// missing native module (Expo Go has no Nitro) never throws at import. In memory, values work
// for the session and reset on reload.

import type { StateStorage } from 'zustand/middleware';

interface KeyValue {
  getString(key: string): string | undefined;
  set(key: string, value: string): void;
  remove(key: string): boolean;
}

export type PersistBackend = 'mmkv' | 'memory';

let store: KeyValue | null = null;
let backend: PersistBackend = 'memory';

function memoryStore(): KeyValue {
  const map = new Map<string, string>();
  return {
    getString: (key) => map.get(key),
    set: (key, value) => void map.set(key, value),
    remove: (key) => map.delete(key),
  };
}

function open(): KeyValue {
  if (store) return store;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy, so Expo Go never loads the native module at import.
    const { createMMKV } = require('react-native-mmkv') as typeof import('react-native-mmkv');
    store = createMMKV({ id: 'blitz-deck' });
    backend = 'mmkv';
  } catch {
    store = memoryStore();
    backend = 'memory';
  }
  return store;
}

/** Zustand `persist` storage over MMKV, or memory where MMKV is missing. */
export const kvStorage: StateStorage = {
  getItem: (name) => open().getString(name) ?? null,
  setItem: (name, value) => open().set(name, value),
  removeItem: (name) => void open().remove(name),
};

/** Which backend the storage settled on (opens it if needed). */
export function persistBackend(): PersistBackend {
  open();
  return backend;
}

/** Test only: point the storage at a given store, or back to lazy opening with `null`. */
export function setKeyValueForTests(next: KeyValue | null): void {
  store = next;
  backend = next ? 'mmkv' : 'memory';
}
