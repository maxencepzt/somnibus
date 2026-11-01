import type { GeoPoint, Meters } from '../geo/types';
import type { LineId, StationId, TransitMode } from '../network/types';
import type { EpochMs } from '../shared/time';

export type WakeStopsBefore = 1 | 2 | 3;

export type Origin =
  | { readonly kind: 'station'; readonly stationId: StationId }
  | { readonly kind: 'position'; readonly position: GeoPoint };

export interface TripRequest {
  readonly lineId: LineId;
  readonly destinationId: StationId;
  readonly origin: Origin;
  readonly wakeStopsBefore: WakeStopsBefore;
}

export interface PlannedLine {
  readonly id: LineId;
  readonly shortName: string;
  readonly longName: string;
  readonly mode: TransitMode;
  readonly color: string;
  readonly textColor: string;
}

export interface PlannedStop {
  readonly id: StationId;
  readonly name: string;
  readonly position: GeoPoint;
  /** Temps estimé depuis l'origine, en secondes (0 pour l'origine). */
  readonly secondsFromOrigin: number;
}

export interface TriggerZone {
  readonly center: GeoPoint;
  readonly radiusMeters: Meters;
}

/**
 * Trajet planifié, autosuffisant : l'UI, la machine à états et la persistance native
 * n'ont pas besoin du réseau complet pour l'utiliser.
 */
export interface TripPlan {
  readonly line: PlannedLine;
  /** Direction affichée, ex. "La Défense". */
  readonly headsign: string;
  /** De l'origine (index 0) à la destination (dernier index) incluses. */
  readonly stops: readonly PlannedStop[];
  /** Index dans `stops` de l'arrêt où l'alarme doit sonner. 1 ≤ wakeIndex < stops.length - 1. */
  readonly wakeIndex: number;
  readonly wakeStopsBefore: WakeStopsBefore;
  readonly zone: TriggerZone;
  readonly plannedAt: EpochMs;
  readonly estimatedWakeAt: EpochMs;
  readonly estimatedArrivalAt: EpochMs;
  /** Échéance du filet temporel côté JS. Le filet natif est programmé un peu après (voir la machine à états). */
  readonly safetyNetAt: EpochMs;
}

export type PlanError =
  | { readonly code: 'UNKNOWN_LINE'; readonly lineId: LineId }
  | { readonly code: 'UNKNOWN_STATION'; readonly stationId: StationId }
  | { readonly code: 'STATION_NOT_ON_LINE'; readonly stationId: StationId }
  | { readonly code: 'SAME_STATION' }
  /** L'origine par position est trop loin de toute station de la ligne : demander la station de départ. */
  | { readonly code: 'ORIGIN_TOO_FAR'; readonly distanceMeters: Meters }
  /** Aucune desserte ne va de l'origine vers la destination. */
  | { readonly code: 'NO_ROUTE' }
  /** Pas assez d'arrêts entre l'origine et la destination pour le réglage demandé. */
  | { readonly code: 'TOO_FEW_STOPS'; readonly maxWakeStopsBefore: number };
