import { InMemoryKeyValueStore } from '@/adapters/fake';
import type { AlarmSettings } from '@/domain/alarm/types';
import type { Favorite } from '@/domain/favorites/types';

import {
  KvFavoritesRepository,
  KvSettingsRepository,
  KvTripJournalRepository,
} from './repositories';

const favorite = (id: string, order: number): Favorite => ({
  id,
  lineId: 'L1',
  originId: null,
  destinationId: 'D',
  wakeStopsBefore: 1,
  createdAt: 0,
  lastUsedAt: null,
  order,
});

const defaults: AlarmSettings = {
  output: 'soundAndVibration',
  headphonesOnly: true,
  vibrationPatternId: 'crescendo',
  soundId: 'gentleChime',
  escalationDelaySeconds: 30,
};

describe('KvFavoritesRepository', () => {
  it('saves, replaces, lists in order, reorders and removes', () => {
    const repo = new KvFavoritesRepository(new InMemoryKeyValueStore());
    repo.save(favorite('a', 1));
    repo.save(favorite('b', 0));
    repo.save({ ...favorite('a', 1), destinationId: 'E' });
    expect(repo.list().map((f) => f.id)).toEqual(['b', 'a']);
    expect(repo.list()[1]?.destinationId).toBe('E');

    repo.reorder(['a', 'b']);
    expect(repo.list().map((f) => f.id)).toEqual(['a', 'b']);

    repo.remove('a');
    expect(repo.list().map((f) => f.id)).toEqual(['b']);
  });
});

describe('KvSettingsRepository', () => {
  it('falls back to defaults and merges stored values over them', () => {
    const store = new InMemoryKeyValueStore();
    const repo = new KvSettingsRepository(store, defaults);
    expect(repo.loadAlarmSettings()).toEqual(defaults);

    store.set('settings.alarm.v1', { output: 'vibration' });
    expect(repo.loadAlarmSettings()).toEqual({ ...defaults, output: 'vibration' });

    repo.saveAlarmSettings({ ...defaults, soundId: 'risingTone' });
    expect(repo.loadAlarmSettings().soundId).toBe('risingTone');
  });
});

describe('KvTripJournalRepository', () => {
  it('records entries per trip, newest trip first, and exports json', () => {
    const repo = new KvTripJournalRepository(new InMemoryKeyValueStore());
    repo.startTrip('t1', 100);
    repo.append('t1', { kind: 'note', at: 101, message: 'hello' });
    repo.startTrip('t2', 200);
    repo.append('unknown', { kind: 'note', at: 1, message: 'ignored' });

    expect(repo.list().map((t) => t.id)).toEqual(['t2', 't1']);
    expect(JSON.parse(repo.export('t1'))).toEqual({
      id: 't1',
      startedAt: 100,
      entries: [{ kind: 'note', at: 101, message: 'hello' }],
    });
    expect(repo.export('nope')).toBe('null');
  });

  it('keeps storage bounded', () => {
    const repo = new KvTripJournalRepository(new InMemoryKeyValueStore(), {
      maxTrips: 2,
      maxEntriesPerTrip: 1,
    });
    repo.startTrip('t1', 1);
    repo.startTrip('t2', 2);
    repo.startTrip('t3', 3);
    repo.append('t3', { kind: 'note', at: 4, message: 'kept' });
    repo.append('t3', { kind: 'note', at: 5, message: 'dropped' });

    expect(repo.list().map((t) => t.id)).toEqual(['t3', 't2']);
    expect(repo.list()[0]?.entries).toHaveLength(1);

    repo.clear();
    expect(repo.list()).toEqual([]);
  });
});
