import { SqliteKeyValueStore } from '@/adapters/storage';

import { PreferencesRepository } from './preferences';

let instance: PreferencesRepository | null = null;

/** Préférences de l'app sur le même stockage SQLite que les services (créées une fois). */
export function runtimePreferences(): PreferencesRepository {
  instance ??= new PreferencesRepository(new SqliteKeyValueStore());
  return instance;
}
