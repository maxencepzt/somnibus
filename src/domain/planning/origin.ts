import type { GeoPoint, Meters } from '../geo/types';
import { findLine, nearestLineStation } from '../network/queries';
import type { LineId, StationId, TransitNetwork } from '../network/types';
import { err, ok, type Result } from '../shared/result';

/** Distance maximale entre la position et la station de départ déduite. */
export const MAX_ORIGIN_DISTANCE_METERS: Meters = 1_500;

export interface ResolvedOrigin {
  readonly stationId: StationId;
  /** Distance à la station, arrondie au mètre. */
  readonly distanceMeters: Meters;
}

export type OriginError =
  /** La station la plus proche de la ligne est trop loin : demander la station de départ. */
  | { readonly code: 'ORIGIN_TOO_FAR'; readonly distanceMeters: Meters }
  /** Ligne inconnue ou sans aucune station connue. */
  | { readonly code: 'NO_STATION' };

/** Station de départ déduite d'une position : la station de la ligne la plus proche, à 1,5 km au plus. */
export function resolveOrigin(
  network: TransitNetwork,
  lineId: LineId,
  position: GeoPoint,
): Result<ResolvedOrigin, OriginError> {
  const line = findLine(network, lineId);
  const nearest = line === undefined ? null : nearestLineStation(network, line, position);
  if (nearest === null) return err({ code: 'NO_STATION' });
  const distanceMeters = Math.round(nearest.distanceMeters);
  if (nearest.distanceMeters > MAX_ORIGIN_DISTANCE_METERS) {
    return err({ code: 'ORIGIN_TOO_FAR', distanceMeters });
  }
  return ok({ stationId: nearest.station.id, distanceMeters });
}
