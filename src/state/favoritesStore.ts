import { sortFavorites, type Favorite, type FavoritesRepository } from '@/domain';

/**
 * Favoris observables : une seule source pour tous les écrans (l'accueil voit tout de suite un
 * favori enregistré depuis le récapitulatif). Une instance par dépôt.
 */
export class FavoritesStore {
  private snapshot: readonly Favorite[];
  private readonly listeners = new Set<() => void>();

  constructor(readonly repository: FavoritesRepository) {
    this.snapshot = sortFavorites(repository.list());
  }

  getSnapshot = (): readonly Favorite[] => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Applique une écriture sur le dépôt puis notifie les écrans. */
  update(write: (repository: FavoritesRepository) => void): void {
    write(this.repository);
    this.snapshot = sortFavorites(this.repository.list());
    for (const listener of [...this.listeners]) listener();
  }
}

const stores = new WeakMap<FavoritesRepository, FavoritesStore>();

export function favoritesStoreFor(repository: FavoritesRepository): FavoritesStore {
  let store = stores.get(repository);
  if (!store) {
    store = new FavoritesStore(repository);
    stores.set(repository, store);
  }
  return store;
}
