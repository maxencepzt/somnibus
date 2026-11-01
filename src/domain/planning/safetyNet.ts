import type { DurationMs, EpochMs } from '../shared/time';
import type { PlannedStop, TripPlan } from './types';

/** Marge du filet : part du temps restant jusqu'à l'arrêt de réveil (retards, arrêts prolongés). */
export const SAFETY_NET_MARGIN_RATIO = 0.2;
/** Plancher de la marge. */
export const SAFETY_NET_MIN_MARGIN_MS: DurationMs = 60_000;
/** Plafond de la marge. */
export const SAFETY_NET_MAX_MARGIN_MS: DurationMs = 240_000;
/** Le filet sonne au plus tard ce délai avant l'arrivée estimée à destination. */
export const SAFETY_NET_LEAD_BEFORE_ARRIVAL_MS: DurationMs = 30_000;

export interface SafetyNetInput {
  readonly now: EpochMs;
  /** Arrivée estimée à l'arrêt de réveil. */
  readonly wakeAt: EpochMs;
  /** Arrivée estimée à destination. */
  readonly arrivalAt: EpochMs;
}

/**
 * Échéance du filet temporel : arrivée estimée au réveil + marge,
 * bornée pour sonner avant l'arrivée à destination, jamais avant le réveil estimé ni dans le passé.
 */
export function computeSafetyNetAt({ now, wakeAt, arrivalAt }: SafetyNetInput): EpochMs {
  const margin = Math.min(
    SAFETY_NET_MAX_MARGIN_MS,
    Math.max(SAFETY_NET_MIN_MARGIN_MS, SAFETY_NET_MARGIN_RATIO * (wakeAt - now)),
  );
  const latest = arrivalAt - SAFETY_NET_LEAD_BEFORE_ARRIVAL_MS;
  return Math.round(Math.max(now, wakeAt, Math.min(wakeAt + margin, latest)));
}

/**
 * Échéance du filet recalculée quand la progression avance : on suppose la station
 * `reachedIndex` atteinte à `now`, et on reprend les temps estimés à partir d'elle.
 * Corrige l'attente sur le quai et les retards accumulés depuis la planification.
 */
export function recomputeSafetyNetAt(plan: TripPlan, reachedIndex: number, now: EpochMs): EpochMs {
  const last = plan.stops.length - 1;
  const reached = Math.min(Math.max(0, reachedIndex), last);
  const secondsAt = (index: number) => (plan.stops[index] as PlannedStop).secondsFromOrigin;
  const base = secondsAt(reached);
  return computeSafetyNetAt({
    now,
    wakeAt: now + Math.max(0, secondsAt(plan.wakeIndex) - base) * 1_000,
    arrivalAt: now + (secondsAt(last) - base) * 1_000,
  });
}
