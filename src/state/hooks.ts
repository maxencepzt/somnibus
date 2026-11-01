import { useCallback, useState, useSyncExternalStore } from 'react';

import type { SafetyNetState, TripIssue } from '@/application';
import {
  createFavorite,
  markFavoriteUsed,
  type AlarmSettings,
  type Favorite,
  type FavoriteError,
  type NewFavorite,
  type Result,
  type TripState,
} from '@/domain';

import { favoritesStoreFor } from './favoritesStore';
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

/** État du filet natif (programmé, non programmé, incertain), relu à chaque notification. */
export function useSafetyNet(): SafetyNetState {
  const { trip } = useServices();
  return useSyncExternalStore(
    useCallback((onChange) => trip.subscribe(onChange), [trip]),
    () => trip.getSafetyNet(),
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
  const store = favoritesStoreFor(repository);
  const favorites = useSyncExternalStore(store.subscribe, store.getSnapshot);

  const add = useCallback(
    (input: Omit<NewFavorite, 'id'>) => {
      const result = createFavorite({ ...input, id: newId() }, repository.list(), clock.now());
      if (result.ok) store.update((r) => r.save(result.value));
      return result;
    },
    [repository, store, clock, newId],
  );

  const remove = useCallback((id: string) => store.update((r) => r.remove(id)), [store]);

  const markUsed = useCallback(
    (id: string) => {
      const favorite = repository.list().find((f) => f.id === id);
      if (favorite) store.update((r) => r.save(markFavoriteUsed(favorite, clock.now())));
    },
    [repository, store, clock],
  );

  const reorder = useCallback(
    (ids: readonly string[]) => store.update((r) => r.reorder(ids)),
    [store],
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
