import { haversineMeters } from '../geo/distance';
import {
  DEFAULT_ARRIVAL_RADIUS_METERS,
  distanceAlongPolyline,
  locateOnPolyline,
  reachedIndexOnPolyline,
} from '../geo/polyline';
import type { Meters } from '../geo/types';
import type { TransitMode } from '../network/types';
import type { TripPlan } from '../planning/types';
import type { DurationMs, EpochMs } from '../shared/time';
import type { TripProgress } from '../trip/types';
import type { LocationFix } from './types';

/** Au-delà de cette incertitude, une position ne déclenche jamais seule (elle fait avancer la progression). */
export const IMPRECISE_FIX_ACCURACY_METERS: Meters = 1_500;

/** Une position plus loin que ça du tracé ne fait pas avancer la progression. */
export const OFF_ROUTE_TOLERANCE_METERS: Meters = 1_000;

/** Distance à laquelle une station est considérée comme atteinte. */
export const STATION_ARRIVAL_RADIUS_METERS: Meters = DEFAULT_ARRIVAL_RADIUS_METERS;

/**
 * Fenêtre de recherche sur le tracé, en segments après la dernière station atteinte :
 * une ligne en boucle ou en lasso repasse près des mêmes endroits plus loin.
 */
export const SEARCH_WINDOW_SEGMENTS = 3;

/** Une position plus ancienne que la précédente de plus de ce délai est ignorée. */
export const STALE_FIX_TOLERANCE_MS: DurationMs = 30_000;

/** Vitesse maximale plausible le long du tracé, par mode (m/s). */
export const MAX_PLAUSIBLE_SPEED_METERS_PER_SECOND: Readonly<Record<TransitMode, number>> = {
  metro: 25,
  tram: 22,
  bus: 25,
  rer: 45,
  train: 50,
};

/** Tolérance ajoutée à la distance parcourue plausible (rayon d'arrivée, bruit). */
export const PLAUSIBILITY_SLACK_METERS: Meters = 200;

export type FixTrigger = 'zone' | 'progress';

export type FixRejection = 'invalid' | 'stale';

export type FixEvaluation =
  | {
      readonly accepted: true;
      readonly progress: TripProgress;
      readonly trigger: FixTrigger | null;
      readonly distanceToWakeMeters: Meters;
    }
  | {
      readonly accepted: false;
      readonly rejection: FixRejection;
      readonly progress: TripProgress;
      readonly trigger: null;
      readonly distanceToWakeMeters: null;
    };

const isValid = (fix: LocationFix, receivedAt: EpochMs): boolean =>
  Number.isFinite(fix.position.lat) &&
  Number.isFinite(fix.position.lon) &&
  Number.isFinite(fix.timestamp) &&
  Number.isFinite(receivedAt) &&
  Number.isFinite(fix.accuracyMeters) &&
  fix.accuracyMeters >= 0;

const rejected = (progress: TripProgress, rejection: FixRejection): FixEvaluation => ({
  accepted: false,
  rejection,
  progress,
  trigger: null,
  distanceToWakeMeters: null,
});

/** Un arrêt avant le réveil est-il lui-même dans la zone (ligne en boucle ou en lasso) ? */
const earlierStopInZone = (plan: TripPlan): boolean =>
  plan.stops
    .slice(0, Math.max(0, plan.wakeIndex - 1))
    .some((stop) => haversineMeters(stop.position, plan.zone.center) <= plan.zone.radiusMeters);

interface Advance {
  readonly reachedIndex: number;
  readonly position: number;
  readonly pendingIndex: number | null;
  /** L'avance proposée par cette position est jugée aberrante. */
  readonly suspicious: boolean;
}

/**
 * Progression proposée par la position, puis filtrée :
 * - une position imprécise n'avance que d'une station, et à une vitesse plausible ;
 * - une avance de plus d'une station doit être plausible (vitesse le long du tracé)
 *   ou confirmée par une deuxième position.
 */
function advanceOf(
  plan: TripPlan,
  progress: TripProgress,
  fix: LocationFix,
  fixAt: EpochMs,
  precise: boolean,
): Advance {
  const from = progress.reachedIndex;
  const fromPosition = Math.max(from, progress.position ?? from);
  const unchanged: Advance = {
    reachedIndex: from,
    position: fromPosition,
    pendingIndex: null,
    suspicious: false,
  };
  const points = plan.stops.map((st) => st.position);
  const located = locateOnPolyline(points, fix.position, from, SEARCH_WINDOW_SEGMENTS);
  if (located === null || located.distanceMeters > OFF_ROUTE_TOLERANCE_METERS) return unchanged;

  let reached = reachedIndexOnPolyline(points, fix.position, {
    fromIndex: from,
    arrivalRadiusMeters: STATION_ARRIVAL_RADIUS_METERS,
    maxSegments: SEARCH_WINDOW_SEGMENTS,
  });
  let position = Math.max(fromPosition, located.index, reached);
  if (!precise && reached > from + 1) {
    reached = from + 1;
    position = from + 1;
  }
  if (!precise && reached === from) position = fromPosition;

  const jump = reached - from;
  if (jump === 0) return { ...unchanged, position };
  if (precise && jump === 1)
    return { reachedIndex: reached, position, pendingIndex: null, suspicious: false };

  const previousAt = progress.lastFixAt ?? progress.lastFix?.timestamp ?? plan.plannedAt;
  const seconds = Math.max(1, (fixAt - previousAt) / 1_000);
  const travelled = distanceAlongPolyline(points, fromPosition, position);
  const reachable =
    MAX_PLAUSIBLE_SPEED_METERS_PER_SECOND[plan.line.mode] * seconds + PLAUSIBILITY_SLACK_METERS;
  if (travelled <= reachable) {
    return { reachedIndex: reached, position, pendingIndex: null, suspicious: false };
  }
  if (!precise) return { ...unchanged, suspicious: true };
  if (progress.pendingIndex !== undefined) {
    // Deuxième position qui confirme une avance de plusieurs stations.
    const confirmed = Math.min(progress.pendingIndex, reached);
    return {
      reachedIndex: confirmed,
      position: confirmed === reached ? position : confirmed,
      pendingIndex: null,
      suspicious: false,
    };
  }
  return { ...unchanged, pendingIndex: reached, suspicious: true };
}

/**
 * Évalue une position pendant le trajet : nouvelle progression et déclenchement éventuel.
 *
 * - `receivedAt` (horloge de l'app) borne l'horodatage de la position : une position datée
 *   dans le futur ne bloque pas les suivantes ; une position plus ancienne que la précédente
 *   de plus de `STALE_FIX_TOLERANCE_MS` est ignorée ;
 * - la progression ne recule jamais, ignore les positions loin du tracé et ne cherche que
 *   quelques segments plus loin ; les avances improbables attendent une confirmation ;
 * - 'zone' : position précise et plausible dans la zone de l'arrêt de réveil (si un arrêt
 *   antérieur est aussi dans la zone, seulement une fois l'arrêt précédant le réveil atteint) ;
 * - 'progress' : position précise alors que la progression a atteint l'arrêt de réveil ;
 * - une position imprécise ne déclenche jamais seule.
 */
export function evaluateFix(
  plan: TripPlan,
  progress: TripProgress,
  fix: LocationFix,
  receivedAt: EpochMs = fix.timestamp,
): FixEvaluation {
  if (!isValid(fix, receivedAt)) return rejected(progress, 'invalid');
  const fixAt = Math.min(fix.timestamp, receivedAt);
  const previousAt = progress.lastFixAt ?? progress.lastFix?.timestamp;
  if (previousAt !== undefined && fixAt < previousAt - STALE_FIX_TOLERANCE_MS) {
    return rejected(progress, 'stale');
  }

  const precise = fix.accuracyMeters <= IMPRECISE_FIX_ACCURACY_METERS;
  const advance = advanceOf(plan, progress, fix, fixAt, precise);
  const distanceToWakeMeters = haversineMeters(fix.position, plan.zone.center);
  const zoneAllowed =
    !advance.suspicious && (advance.reachedIndex >= plan.wakeIndex - 1 || !earlierStopInZone(plan));

  const trigger: FixTrigger | null = !precise
    ? null
    : zoneAllowed && distanceToWakeMeters <= plan.zone.radiusMeters
      ? 'zone'
      : advance.reachedIndex >= plan.wakeIndex
        ? 'progress'
        : null;

  const next: TripProgress = {
    reachedIndex: advance.reachedIndex,
    lastFix: fix,
    position: advance.position,
    lastFixAt: Math.max(fixAt, previousAt ?? fixAt),
    ...(advance.pendingIndex === null ? {} : { pendingIndex: advance.pendingIndex }),
  };
  return { accepted: true, progress: next, trigger, distanceToWakeMeters };
}
