import type { EpochMs, GeoPoint } from '@/domain';

export interface CurrentPosition {
  readonly position: GeoPoint;
  readonly accuracyMeters: number;
  readonly timestamp: EpochMs;
}

/**
 * Position ponctuelle avant un trajet (station « ici », sens déduit de la position).
 * Distincte du suivi continu du TripTracker, qui ne tourne que pendant un trajet.
 */
export interface CurrentPositionProvider {
  /** null si la permission manque ou si aucune position n'est disponible à temps. */
  current(): Promise<CurrentPosition | null>;
}
