import { SqliteKeyValueStore } from './SqliteKeyValueStore';

function fakeStorage() {
  const data = new Map<string, string>();
  return {
    getItemSync: (k: string) => data.get(k) ?? null,
    setItemSync: (k: string, v: string) => void data.set(k, v),
    removeItemSync: (k: string) => data.delete(k),
    raw: data,
  };
}

describe('SqliteKeyValueStore', () => {
  it('round-trips json values and tolerates corrupted entries', () => {
    const storage = fakeStorage();
    const store = new SqliteKeyValueStore(storage);
    store.set('k', { a: 1 });
    expect(store.get('k')).toEqual({ a: 1 });

    storage.raw.set('broken', '{nope');
    expect(store.get('broken')).toBeNull();

    store.remove('k');
    expect(store.get('k')).toBeNull();
  });
});
