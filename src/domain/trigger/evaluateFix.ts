import { haversineMeters } from '../geo/distance';
import {
  DEFAULT_ARRIVAL_RADIUS_METERS,
  locateOnPolyline,
  reachedIndexOnPolyline,
} from '../geo/polyline';
import type { Meters } from '../geo/types';
import type { TripPlan } from '../planning/types';
import type { TripProgress } from '../trip/types';
import type { LocationFix } from './types';

/** Au-delà de cette incertitude, une position ne déclenche jamais seule (elle fait avancer la progression). */
export const IMPRECISE_FIX_ACCURACY_METERS: Meters = 1_500;

/** Une position plus loin que ça du tracé ne fait pas avancer la progression. */
export const OFF_ROUTE_TOLERANCE_METERS: Meters = 1_000;

/** Distance à laquelle une station est considérée comme atteinte. */
export const STATION_ARRIVAL_RADIUS_METERS: Meters = DEFAULT_ARRIVAL_RADIUS_METERS;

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

const isValid = (fix: LocationFix): boolean =>
  Number.isFinite(fix.position.lat) &&
  Number.isFinite(fix.position.lon) &&
  Number.isFinite(fix.timestamp) &&
  Number.isFinite(fix.accuracyMeters) &&
  fix.accuracyMeters >= 0;

const rejected = (progress: TripProgress, rejection: FixRejection): FixEvaluation => ({
  accepted: false,
  rejection,
  progress,
  trigger: null,
  distanceToWakeMeters: null,
});

/**
 * Évalue une position pendant le trajet : nouvelle progression et déclenchement éventuel.
 *
 * - position malformée ou plus ancienne que la dernière : ignorée ;
 * - la progression ne recule jamais et ignore les positions trop loin du tracé ;
 * - 'zone' : position précise dans la zone de l'arrêt de réveil ;
 * - 'progress' : position précise alors que la progression a atteint l'arrêt de réveil ;
 * - une position imprécise ne déclenche jamais seule.
 */
export function evaluateFix(
  plan: TripPlan,
  progress: TripProgress,
  fix: LocationFix,
): FixEvaluation {
  if (!isValid(fix)) return rejected(progress, 'invalid');
  if (progress.lastFix !== null && fix.timestamp < progress.lastFix.timestamp) {
    return rejected(progress, 'stale');
  }

  const points = plan.stops.map((s) => s.position);
  const located = locateOnPolyline(points, fix.position, progress.reachedIndex);
  const onRoute = located !== null && located.distanceMeters <= OFF_ROUTE_TOLERANCE_METERS;
  const reachedIndex = onRoute
    ? reachedIndexOnPolyline(points, fix.position, {
        fromIndex: progress.reachedIndex,
        arrivalRadiusMeters: STATION_ARRIVAL_RADIUS_METERS,
      })
    : progress.reachedIndex;

  const distanceToWakeMeters = haversineMeters(fix.position, plan.zone.center);
  const precise = fix.accuracyMeters <= IMPRECISE_FIX_ACCURACY_METERS;
  const trigger: FixTrigger | null = !precise
    ? null
    : distanceToWakeMeters <= plan.zone.radiusMeters
      ? 'zone'
      : reachedIndex >= plan.wakeIndex
        ? 'progress'
        : null;

  return {
    accepted: true,
    progress: { reachedIndex, lastFix: fix },
    trigger,
    distanceToWakeMeters,
  };
}
