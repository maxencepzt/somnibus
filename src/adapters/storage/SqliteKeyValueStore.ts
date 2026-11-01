import Storage from 'expo-sqlite/kv-store';

import type { KeyValueStore } from '@/domain/ports';

/** KeyValueStore synchrone sur expo-sqlite/kv-store (local, sans compte, sans backend). */
export class SqliteKeyValueStore implements KeyValueStore {
  constructor(
    private readonly storage: Pick<
      typeof Storage,
      'getItemSync' | 'setItemSync' | 'removeItemSync'
    > = Storage,
  ) {}

  get<T>(key: string): T | null {
    const raw = this.storage.getItemSync(key);
    if (raw === null) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  set<T>(key: string, value: T): void {
    this.storage.setItemSync(key, JSON.stringify(value));
  }

  remove(key: string): void {
    this.storage.removeItemSync(key);
  }
}
