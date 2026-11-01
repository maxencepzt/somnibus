import { useCallback, useState, useSyncExternalStore } from 'react';

import type { TripIssue } from '@/application';
import {
  createFavorite,
  markFavoriteUsed,
  sortFavorites,
  type AlarmSettings,
  type Favorite,
  type FavoriteError,
  type NewFavorite,
  type Result,
  type TripState,
} from '@/domain';

import { useServices } from './ServicesProvider';

/** État du trajet en cours, mis à jour à chaque transition de la machine à états. */
export function useTripState(): TripState {
  const { trip } = useServices();
  return useSyncExternalStore(
    useCallback((onChange) => trip.subscribe(onChange), [trip]),
    () => trip.getState(),
  );
}

/** Incidents du trajet en cours (suivi perdu, filet non programmé…), relus à chaque notification. */
export function useTripIssues(): readonly TripIssue[] {
  const { trip } = useServices();
  return useSyncExternalStore(
    useCallback((onChange) => trip.subscribe(onChange), [trip]),
    () => trip.getIssues(),
  );
}

export interface FavoritesApi {
  readonly favorites: readonly Favorite[];
  add(input: Omit<NewFavorite, 'id'>): Result<Favorite, FavoriteError>;
  remove(id: string): void;
  markUsed(id: string): void;
  reorder(ids: readonly string[]): void;
}

export function useFavorites(): FavoritesApi {
  const { favorites: repository, clock, newId } = useServices();
  const [favorites, setFavorites] = useState(() => sortFavorites(repository.list()));
  const refresh = useCallback(() => setFavorites(sortFavorites(repository.list())), [repository]);

  const add = useCallback(
    (input: Omit<NewFavorite, 'id'>) => {
      const result = createFavorite({ ...input, id: newId() }, repository.list(), clock.now());
      if (result.ok) {
        repository.save(result.value);
        refresh();
      }
      return result;
    },
    [repository, clock, newId, refresh],
  );

  const remove = useCallback(
    (id: string) => {
      repository.remove(id);
      refresh();
    },
    [repository, refresh],
  );

  const markUsed = useCallback(
    (id: string) => {
      const favorite = repository.list().find((f) => f.id === id);
      if (favorite) {
        repository.save(markFavoriteUsed(favorite, clock.now()));
        refresh();
      }
    },
    [repository, clock, refresh],
  );

  const reorder = useCallback(
    (ids: readonly string[]) => {
      repository.reorder(ids);
      refresh();
    },
    [repository, refresh],
  );

  return { favorites, add, remove, markUsed, reorder };
}

export function useAlarmSettings(): readonly [AlarmSettings, (next: AlarmSettings) => void] {
  const { settings } = useServices();
  const [value, setValue] = useState(() => settings.loadAlarmSettings());
  const update = useCallback(
    (next: AlarmSettings) => {
      settings.saveAlarmSettings(next);
      setValue(next);
    },
    [settings],
  );
  return [value, update] as const;
}
