import type { GeoPoint, Meters } from '../geo/types';
import type { EpochMs } from '../shared/time';

export type LocationSource = 'gps' | 'network' | 'unknown';

export interface LocationFix {
  readonly position: GeoPoint;
  /** Rayon d'incertitude horizontal (68 %), en mètres. */
  readonly accuracyMeters: Meters;
  readonly timestamp: EpochMs;
  readonly source: LocationSource;
}
