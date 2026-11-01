import type { TripPlan } from '../planning/types';
import type { TripState, TripStatus } from './types';

/**
 * Statut affiché (Live Activity, notification persistante).
 * En phase 'alarming', il n'y a plus d'arrêt « avant le réveil » : 0.
 */
export function toTripStatus(
  plan: TripPlan,
  reachedIndex: number,
  phase: TripStatus['phase'],
): TripStatus {
  const last = plan.stops.length - 1;
  return {
    lineShortName: plan.line.shortName,
    lineColor: plan.line.color,
    lineTextColor: plan.line.textColor,
    wakeStationName: plan.stops[plan.wakeIndex]?.name ?? '',
    destinationName: plan.stops[last]?.name ?? '',
    stopsBeforeWake: phase === 'alarming' ? 0 : Math.max(0, plan.wakeIndex - reachedIndex),
    phase,
  };
}

/** Statut d'un état de trajet actif, ou null hors trajet. */
export function statusOfState(state: TripState): TripStatus | null {
  switch (state.phase) {
    case 'riding':
    case 'alarming':
      return toTripStatus(state.plan, state.progress.reachedIndex, state.phase);
    default:
      return null;
  }
}
