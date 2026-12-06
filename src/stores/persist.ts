// Key value storage for persisted stores (spec 0012, AC-1): MMKV on dev and production builds,
// memory in Expo Go. MMKV loads through a lazy `require` inside try/catch on first use, so a
// missing native module (Expo Go has no Nitro) never throws at import. In memory, values work
// for the session and reset on reload. A storage fault never throws to the caller (a toggle or
// a chip tap): reads give null, writes are dropped, and each kind leaves one breadcrumb.

import type { StateStorage } from 'zustand/middleware';

import { addBreadcrumb } from '@/services/sentry';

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
  } catch (error) {
    // Expected in Expo Go; on a real build it means nothing will be saved this session.
    addBreadcrumb('persist', 'MMKV unavailable, using memory', { error: String(error) });
    store = memoryStore();
    backend = 'memory';
  }
  return store;
}

const reported = new Set<string>();

function guard<T>(action: string, name: string, fallback: T, run: () => T): T {
  try {
    return run();
  } catch (error) {
    if (!reported.has(action)) {
      reported.add(action);
      addBreadcrumb('persist', `${action} failed`, { key: name, error: String(error) });
    }
    return fallback;
  }
}

/** Zustand `persist` storage over MMKV, or memory where MMKV is missing. Never throws. */
export const kvStorage: StateStorage = {
  getItem: (name) => guard('read', name, null, () => open().getString(name) ?? null),
  setItem: (name, value) => guard('write', name, undefined, () => open().set(name, value)),
  removeItem: (name) => guard('remove', name, undefined, () => void open().remove(name)),
};

/** Which backend the storage settled on (opens it if needed). */
export function persistBackend(): PersistBackend {
  open();
  return backend;
}

/** Test only: point the storage at a given store, or back to lazy opening with `null`. */
export function setKeyValueForTests(next: KeyValue | null): void {
  reported.clear();
  store = next;
  backend = next ? 'mmkv' : 'memory';
}
