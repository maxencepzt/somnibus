import type { AlarmSettings } from '@/domain/alarm/types';
import type { Favorite } from '@/domain/favorites/types';
import type { JournalEntry, JournalTrip } from '@/domain/journal/types';
import type {
  FavoritesRepository,
  KeyValueStore,
  SettingsRepository,
  TripJournalRepository,
} from '@/domain/ports';
import type { EpochMs } from '@/domain/shared/time';

const KEYS = {
  favorites: 'favorites.v1',
  alarmSettings: 'settings.alarm.v1',
  journal: 'journal.v1',
} as const;

export class KvFavoritesRepository implements FavoritesRepository {
  constructor(private readonly store: KeyValueStore) {}

  list(): readonly Favorite[] {
    return [...this.read()].sort((a, b) => a.order - b.order);
  }

  save(favorite: Favorite): void {
    this.write([...this.read().filter((f) => f.id !== favorite.id), favorite]);
  }

  remove(id: string): void {
    this.write(this.read().filter((f) => f.id !== id));
  }

  reorder(ids: readonly string[]): void {
    this.write(
      this.read().map((f) => {
        const index = ids.indexOf(f.id);
        return index === -1 ? f : { ...f, order: index };
      }),
    );
  }

  private read(): readonly Favorite[] {
    return this.store.get<Favorite[]>(KEYS.favorites) ?? [];
  }

  private write(favorites: readonly Favorite[]): void {
    this.store.set(KEYS.favorites, favorites);
  }
}

export class KvSettingsRepository implements SettingsRepository {
  constructor(
    private readonly store: KeyValueStore,
    private readonly defaults: AlarmSettings,
  ) {}

  loadAlarmSettings(): AlarmSettings {
    // Fusion avec les défauts : un réglage ajouté dans une version future reste renseigné.
    return {
      ...this.defaults,
      ...(this.store.get<Partial<AlarmSettings>>(KEYS.alarmSettings) ?? {}),
    };
  }

  saveAlarmSettings(settings: AlarmSettings): void {
    this.store.set(KEYS.alarmSettings, settings);
  }
}

interface StoredJournal {
  readonly trips: readonly JournalTrip[];
}

export interface JournalLimits {
  /** Nombre de trajets conservés (les plus anciens sont supprimés). */
  readonly maxTrips: number;
  /** Nombre d'entrées par trajet (les suivantes sont ignorées). */
  readonly maxEntriesPerTrip: number;
}

export const DEFAULT_JOURNAL_LIMITS: JournalLimits = { maxTrips: 20, maxEntriesPerTrip: 5000 };

export class KvTripJournalRepository implements TripJournalRepository {
  constructor(
    private readonly store: KeyValueStore,
    private readonly limits: JournalLimits = DEFAULT_JOURNAL_LIMITS,
  ) {}

  startTrip(id: string, at: EpochMs): void {
    const trips = [
      ...this.read().trips.filter((t) => t.id !== id),
      { id, startedAt: at, entries: [] },
    ];
    this.write({ trips: trips.slice(-this.limits.maxTrips) });
  }

  append(tripId: string, entry: JournalEntry): void {
    const journal = this.read();
    this.write({
      trips: journal.trips.map((trip) =>
        trip.id === tripId && trip.entries.length < this.limits.maxEntriesPerTrip
          ? { ...trip, entries: [...trip.entries, entry] }
          : trip,
      ),
    });
  }

  list(): readonly JournalTrip[] {
    return [...this.read().trips].sort((a, b) => b.startedAt - a.startedAt);
  }

  export(tripId: string): string {
    const trip = this.read().trips.find((t) => t.id === tripId);
    return JSON.stringify(trip ?? null, null, 2);
  }

  clear(): void {
    this.store.remove(KEYS.journal);
  }

  private read(): StoredJournal {
    return this.store.get<StoredJournal>(KEYS.journal) ?? { trips: [] };
  }

  private write(journal: StoredJournal): void {
    this.store.set(KEYS.journal, journal);
  }
}
