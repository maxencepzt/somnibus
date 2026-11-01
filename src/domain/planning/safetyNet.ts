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

/**
 * Le filet natif (AlarmKit / AlarmManager) est programmé ce délai après l'échéance JS :
 * quand JS est vivant, son filet sonne en premier (tic toutes les 5 s) et annule le natif.
 */
export const NATIVE_SAFETY_NET_DELAY_MS: DurationMs = 15_000;
/** Le filet natif sonne au plus tard ce délai avant l'arrivée estimée à destination. */
export const NATIVE_SAFETY_NET_ARRIVAL_MARGIN_MS: DurationMs = 15_000;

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

/** Échéance du filet natif : après celle de JS, mais jamais après l'arrivée estimée moins une marge. */
export function nativeSafetyNetAt(safetyNetAt: EpochMs, arrivalAt: EpochMs): EpochMs {
  return Math.max(
    safetyNetAt,
    Math.min(
      safetyNetAt + NATIVE_SAFETY_NET_DELAY_MS,
      arrivalAt - NATIVE_SAFETY_NET_ARRIVAL_MARGIN_MS,
    ),
  );
}

/** Temps estimé depuis l'origine (s) à une position fractionnaire le long des arrêts. */
export function secondsAtPosition(plan: TripPlan, position: number): number {
  const last = plan.stops.length - 1;
  const p = Math.min(Math.max(0, Number.isFinite(position) ? position : 0), last);
  const i = Math.floor(p);
  const here = (plan.stops[i] as PlannedStop).secondsFromOrigin;
  const next = plan.stops[i + 1]?.secondsFromOrigin ?? here;
  return here + (p - i) * (next - here);
}

export interface TripEstimate {
  readonly wakeAt: EpochMs;
  readonly arrivalAt: EpochMs;
  readonly safetyNetAt: EpochMs;
}

/**
 * Estimations recalculées quand la progression avance : on suppose la position
 * fractionnaire `position` (2.4 = entre la 3e et la 4e station) atteinte à `now`.
 * Corrige l'attente sur le quai et les retards accumulés depuis la planification.
 */
export function estimateFrom(plan: TripPlan, position: number, now: EpochMs): TripEstimate {
  const base = secondsAtPosition(plan, position);
  const wakeSeconds = (plan.stops[plan.wakeIndex] as PlannedStop).secondsFromOrigin;
  const arrivalSeconds = (plan.stops[plan.stops.length - 1] as PlannedStop).secondsFromOrigin;
  const wakeAt = Math.round(now + Math.max(0, wakeSeconds - base) * 1_000);
  const arrivalAt = Math.round(now + Math.max(0, arrivalSeconds - base) * 1_000);
  return { wakeAt, arrivalAt, safetyNetAt: computeSafetyNetAt({ now, wakeAt, arrivalAt }) };
}

/** Échéance du filet recalculée à partir d'une position fractionnaire (voir `estimateFrom`). */
export function recomputeSafetyNetAt(plan: TripPlan, position: number, now: EpochMs): EpochMs {
  return estimateFrom(plan, position, now).safetyNetAt;
}
