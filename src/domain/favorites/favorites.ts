import type { GeoPoint } from '../geo/types';
import type { TripRequest } from '../planning/types';
import { err, ok, type Result } from '../shared/result';
import type { EpochMs } from '../shared/time';
import type { Favorite } from './types';

/** Ce que l'appelant fournit pour créer un favori (l'identifiant vient de la couche application). */
export type NewFavorite = Pick<
  Favorite,
  'id' | 'lineId' | 'originId' | 'destinationId' | 'wakeStopsBefore'
>;

export type FavoriteError =
  { readonly code: 'DUPLICATE'; readonly existingId: string } | { readonly code: 'SAME_STATION' };

type TripKey = Pick<Favorite, 'lineId' | 'originId' | 'destinationId'>;

/** Favori décrivant le même trajet (ligne, départ, destination), le réglage de réveil mis à part. */
export function findDuplicate(
  favorites: readonly Favorite[],
  candidate: TripKey,
  ignoreId?: string,
): Favorite | undefined {
  return favorites.find(
    (f) =>
      f.id !== ignoreId &&
      f.lineId === candidate.lineId &&
      f.originId === candidate.originId &&
      f.destinationId === candidate.destinationId,
  );
}

export function createFavorite(
  input: NewFavorite,
  existing: readonly Favorite[],
  now: EpochMs,
): Result<Favorite, FavoriteError> {
  if (input.originId === input.destinationId) return err({ code: 'SAME_STATION' });
  const duplicate = findDuplicate(existing, input);
  if (duplicate !== undefined) return err({ code: 'DUPLICATE', existingId: duplicate.id });
  const order = existing.reduce((max, f) => Math.max(max, f.order + 1), 0);
  return ok({ ...input, createdAt: now, lastUsedAt: null, order });
}

export type FavoriteRequestError = { readonly code: 'POSITION_REQUIRED' };

/** Demande de trajet d'un favori ; sans origine enregistrée, il faut la position courante. */
export function favoriteToTripRequest(
  favorite: Favorite,
  position: GeoPoint | null,
): Result<TripRequest, FavoriteRequestError> {
  const base = {
    lineId: favorite.lineId,
    destinationId: favorite.destinationId,
    wakeStopsBefore: favorite.wakeStopsBefore,
  };
  if (favorite.originId !== null) {
    return ok({ ...base, origin: { kind: 'station', stationId: favorite.originId } });
  }
  if (position === null) return err({ code: 'POSITION_REQUIRED' });
  return ok({ ...base, origin: { kind: 'position', position } });
}

/** Ordre croissant, puis utilisé le plus récemment, puis jamais utilisé, puis créé le plus tôt. */
export function sortFavorites(favorites: readonly Favorite[]): readonly Favorite[] {
  return [...favorites].sort(
    (a, b) =>
      a.order - b.order ||
      (b.lastUsedAt ?? -Infinity) - (a.lastUsedAt ?? -Infinity) ||
      a.createdAt - b.createdAt,
  );
}

export function markFavoriteUsed(favorite: Favorite, now: EpochMs): Favorite {
  return { ...favorite, lastUsedAt: now };
}

/**
 * Renumérote les favoris selon la liste d'identifiants (0, 1, 2…).
 * Identifiants inconnus ignorés, doublons comptés une fois ; favoris absents de la liste placés après, dans leur ordre actuel.
 */
export function reorderFavorites(
  favorites: readonly Favorite[],
  ids: readonly string[],
): readonly Favorite[] {
  const byId = new Map(favorites.map((f) => [f.id, f]));
  // Un identifiant répété ne compte qu'à sa première place.
  const listed = [...new Set(ids)].flatMap((id) => {
    const f = byId.get(id);
    return f === undefined ? [] : [f];
  });
  const rest = sortFavorites(favorites.filter((f) => !ids.includes(f.id)));
  return [...listed, ...rest].map((f, order) => ({ ...f, order }));
}

/** Déplace un favori à la position donnée (bornée) et renumérote la liste. */
export function moveFavorite(
  favorites: readonly Favorite[],
  id: string,
  toIndex: number,
): readonly Favorite[] {
  const ids = sortFavorites(favorites).map((f) => f.id);
  const from = ids.indexOf(id);
  if (from !== -1) {
    ids.splice(from, 1);
    ids.splice(Math.min(Math.max(0, toIndex), ids.length), 0, id);
  }
  return reorderFavorites(favorites, ids);
}
