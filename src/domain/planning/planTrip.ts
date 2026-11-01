import { haversineMeters } from '../geo/distance';
import type { Meters } from '../geo/types';
import {
  findLine,
  lineServesStation,
  nearestLineStation,
  patternsServing,
  type NearestStation,
} from '../network/queries';
import type {
  Line,
  Pattern,
  Station,
  StationId,
  TransitMode,
  TransitNetwork,
} from '../network/types';
import { err, ok, type Result } from '../shared/result';
import type { EpochMs } from '../shared/time';
import { zoneRadiusMeters } from '../trigger/zone';
import { computeSafetyNetAt } from './safetyNet';
import type { PlanError, PlannedStop, TripPlan, TripRequest } from './types';

/** Distance maximale entre la position et la station de départ déduite. */
export const MAX_ORIGIN_DISTANCE_METERS: Meters = 1_500;

/**
 * Une desserte n'est retenue (choix des arrêts comme estimation des temps) que si elle
 * représente au moins cette part des voyages de la desserte la plus fréquente du trajet.
 */
export const FREQUENT_PATTERN_MIN_TRIP_SHARE = 0.1;

/** Vitesse commerciale de repli quand un temps de parcours manque, en m/s. */
export const FALLBACK_SPEED_METERS_PER_SECOND: Readonly<Record<TransitMode, number>> = {
  metro: 8,
  tram: 6,
  bus: 5,
  rer: 14,
  train: 16,
};

type Resolved<T> = Result<T, PlanError>;

function resolveStation(
  network: TransitNetwork,
  line: Line,
  stationId: StationId,
): Resolved<Station> {
  const station = network.stations[stationId];
  if (station === undefined) return err({ code: 'UNKNOWN_STATION', stationId });
  if (!lineServesStation(line, stationId)) return err({ code: 'STATION_NOT_ON_LINE', stationId });
  return ok(station);
}

function resolveOrigin(
  network: TransitNetwork,
  line: Line,
  request: TripRequest,
): Resolved<Station> {
  if (request.origin.kind === 'station') {
    return resolveStation(network, line, request.origin.stationId);
  }
  const nearest = nearestLineStation(network, line, request.origin.position);
  // La destination est déjà connue et desservie : la ligne a au moins une station.
  const { station, distanceMeters } = nearest as NearestStation;
  if (distanceMeters > MAX_ORIGIN_DISTANCE_METERS) {
    return err({ code: 'ORIGIN_TOO_FAR', distanceMeters: Math.round(distanceMeters) });
  }
  return ok(station);
}

interface Leg {
  readonly pattern: Pattern;
  readonly from: number;
  readonly to: number;
}

const legOf = (pattern: Pattern, originId: StationId, destinationId: StationId): Leg => {
  const from = pattern.stationIds.indexOf(originId);
  return { pattern, from, to: pattern.stationIds.indexOf(destinationId, from + 1) };
};

/** La desserte la plus complète (arrêt de réveil le plus tôt), puis la plus fréquente. */
const mostComplete = (legs: readonly Leg[]): Leg =>
  [...legs].sort(
    (a, b) =>
      b.to - b.from - (a.to - a.from) ||
      b.pattern.tripCount - a.pattern.tripCount ||
      a.pattern.id.localeCompare(b.pattern.id),
  )[0] as Leg;

/** Temps de parcours cumulés (s) de chaque arrêt du tronçon, depuis son premier arrêt. */
function cumulativeSeconds(network: TransitNetwork, line: Line, leg: Leg): number[] {
  const cumulative = [0];
  for (let i = leg.from; i < leg.to; i += 1) {
    const raw = leg.pattern.segmentSeconds[i];
    const seconds =
      raw !== undefined && Number.isFinite(raw) && raw >= 0
        ? raw
        : fallbackSeconds(network, line, leg, i);
    cumulative.push((cumulative[cumulative.length - 1] as number) + seconds);
  }
  return cumulative;
}

function fallbackSeconds(network: TransitNetwork, line: Line, leg: Leg, i: number): number {
  const a = network.stations[leg.pattern.stationIds[i] as StationId];
  const b = network.stations[leg.pattern.stationIds[i + 1] as StationId];
  if (a === undefined || b === undefined) return 0;
  return haversineMeters(a.position, b.position) / FALLBACK_SPEED_METERS_PER_SECOND[line.mode];
}

/** Dessertes assez fréquentes pour compter (une mission rarissime n'impose ni arrêts ni temps). */
function frequentLegs(legs: readonly Leg[]): readonly Leg[] {
  const maxTrips = Math.max(...legs.map((l) => l.pattern.tripCount));
  return legs.filter((l) => l.pattern.tripCount >= FREQUENT_PATTERN_MIN_TRIP_SHARE * maxTrips);
}

/** Durée du trajet par la mission fréquente la plus rapide. */
function fastestSeconds(network: TransitNetwork, line: Line, legs: readonly Leg[]): number {
  return Math.min(...legs.map((l) => cumulativeSeconds(network, line, l).pop() as number));
}

/**
 * Planifie un trajet : sens, arrêts de l'origine à la destination, arrêt de réveil,
 * horaires estimés, zone de déclenchement et échéance du filet.
 *
 * Seules les dessertes fréquentes comptent. Les temps suivent la plus complète, ramenés proportionnellement à la mission
 * fréquente la plus rapide : si l'utilisateur monte dans un direct, le filet n'est pas en retard.
 */
export function planTrip(
  network: TransitNetwork,
  request: TripRequest,
  now: EpochMs,
): Result<TripPlan, PlanError> {
  const line = findLine(network, request.lineId);
  if (line === undefined) return err({ code: 'UNKNOWN_LINE', lineId: request.lineId });

  const destination = resolveStation(network, line, request.destinationId);
  if (!destination.ok) return destination;
  const origin = resolveOrigin(network, line, request);
  if (!origin.ok) return origin;
  if (origin.value.id === destination.value.id) return err({ code: 'SAME_STATION' });

  const legs = patternsServing(line, origin.value.id, destination.value.id).map((p) =>
    legOf(p, origin.value.id, destination.value.id),
  );
  if (legs.length === 0) return err({ code: 'NO_ROUTE' });
  const frequent = frequentLegs(legs);
  const leg = mostComplete(frequent);

  const cumulative = cumulativeSeconds(network, line, leg);
  const total = cumulative[cumulative.length - 1] as number;
  const fastest = fastestSeconds(network, line, frequent);
  const scale = (seconds: number) =>
    Math.round(total > 0 && fastest < total ? (seconds * fastest) / total : seconds);

  const stops: PlannedStop[] = [];
  for (let i = leg.from; i <= leg.to; i += 1) {
    const stationId = leg.pattern.stationIds[i] as StationId;
    const station = network.stations[stationId];
    if (station === undefined) return err({ code: 'UNKNOWN_STATION', stationId });
    stops.push({
      id: station.id,
      name: station.name,
      position: station.position,
      secondsFromOrigin: scale(cumulative[i - leg.from] as number),
    });
  }

  const lastIndex = stops.length - 1;
  const wakeIndex = lastIndex - request.wakeStopsBefore;
  if (wakeIndex < 1) return err({ code: 'TOO_FEW_STOPS', maxWakeStopsBefore: lastIndex - 1 });

  const wake = stops[wakeIndex] as PlannedStop;
  const beforeWake = stops[wakeIndex - 1] as PlannedStop;
  const estimatedWakeAt = now + wake.secondsFromOrigin * 1_000;
  const estimatedArrivalAt = now + (stops[lastIndex] as PlannedStop).secondsFromOrigin * 1_000;

  return ok({
    line: {
      id: line.id,
      shortName: line.shortName,
      longName: line.longName,
      mode: line.mode,
      color: line.color,
      textColor: line.textColor,
    },
    headsign: leg.pattern.headsign,
    stops,
    wakeIndex,
    wakeStopsBefore: request.wakeStopsBefore,
    zone: {
      center: wake.position,
      radiusMeters: zoneRadiusMeters(
        line.mode,
        haversineMeters(beforeWake.position, wake.position),
      ),
    },
    plannedAt: now,
    estimatedWakeAt,
    estimatedArrivalAt,
    safetyNetAt: computeSafetyNetAt({
      now,
      wakeAt: estimatedWakeAt,
      arrivalAt: estimatedArrivalAt,
    }),
  });
}
