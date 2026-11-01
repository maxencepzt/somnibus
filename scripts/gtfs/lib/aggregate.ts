import type { Pattern, StationId } from '../../../src/domain/network/types';
import { Histogram } from './median';

/** Durée plancher d'un segment : les horaires à la minute donnent parfois 0 s entre deux gares. */
export const MIN_SEGMENT_SECONDS = 30;
/** Durée de repli quand aucun voyage ne donne d'heure exploitable pour un segment. */
export const FALLBACK_SEGMENT_SECONDS = 60;

export interface TripStop {
  readonly stationId: StationId;
  readonly sequence: number;
  /** Secondes depuis le début du jour de service (peut dépasser 86 400), ou null si absent. */
  readonly arrival: number | null;
  readonly departure: number | null;
}

export interface TripInput {
  readonly routeId: string;
  readonly directionId: 0 | 1;
  readonly headsign: string;
  readonly stops: readonly TripStop[];
}

export interface AggregateStats {
  /** Voyages ignorés car ils desservent moins de deux gares distinctes. */
  shortTrips: number;
  /** Écarts négatifs entre deux arrivées (données incohérentes), ignorés. */
  negativeSegments: number;
  /** Segments sans aucune observation, remplacés par FALLBACK_SEGMENT_SECONDS. */
  fallbackSegments: number;
  /** Segments dont la médiane était sous MIN_SEGMENT_SECONDS. */
  clampedSegments: number;
}

interface Accumulator {
  readonly routeId: string;
  readonly directionId: 0 | 1;
  readonly stationIds: readonly StationId[];
  readonly key: string;
  readonly segments: Histogram[];
  readonly headsigns: Map<string, number>;
  tripCount: number;
}

/**
 * Trie les arrêts d'un voyage par stop_sequence et fusionne les arrêts consécutifs dans la même gare
 * (deux quais d'une même zone d'arrêt). On garde la première arrivée connue dans la gare.
 */
export function collapseStops(stops: readonly TripStop[]): {
  stationIds: StationId[];
  arrivals: (number | null)[];
} {
  const sorted = [...stops].sort((a, b) => a.sequence - b.sequence);
  const stationIds: StationId[] = [];
  const arrivals: (number | null)[] = [];
  for (const stop of sorted) {
    const time = stop.arrival ?? stop.departure;
    const last = stationIds.length - 1;
    if (last >= 0 && stationIds[last] === stop.stationId) {
      if (arrivals[last] === null) arrivals[last] = time;
      continue;
    }
    stationIds.push(stop.stationId);
    arrivals.push(time);
  }
  return { stationIds, arrivals };
}

/**
 * Regroupe les voyages en dessertes (même ligne, même sens, même suite de gares) et accumule,
 * pour chaque segment, l'histogramme des durées observées.
 */
export class PatternAggregator {
  private readonly byKey = new Map<string, Accumulator>();
  readonly stats: AggregateStats = {
    shortTrips: 0,
    negativeSegments: 0,
    fallbackSegments: 0,
    clampedSegments: 0,
  };

  add(trip: TripInput): void {
    const { stationIds, arrivals } = collapseStops(trip.stops);
    if (stationIds.length < 2) {
      this.stats.shortTrips += 1;
      return;
    }
    const key = `${trip.routeId}\u0000${trip.directionId}\u0000${stationIds.join('\u0001')}`;
    let acc = this.byKey.get(key);
    if (!acc) {
      acc = {
        routeId: trip.routeId,
        directionId: trip.directionId,
        stationIds,
        key: stationIds.join('\u0001'),
        segments: stationIds.slice(1).map(() => new Histogram()),
        headsigns: new Map(),
        tripCount: 0,
      };
      this.byKey.set(key, acc);
    }
    acc.tripCount += 1;
    acc.headsigns.set(trip.headsign, (acc.headsigns.get(trip.headsign) ?? 0) + 1);
    acc.segments.forEach((histogram, i) => {
      const from = arrivals[i];
      const to = arrivals[i + 1];
      if (from === null || from === undefined || to === null || to === undefined) return;
      if (to < from) {
        this.stats.negativeSegments += 1;
        return;
      }
      histogram.add(to - from);
    });
  }

  /**
   * Dessertes par route_id, triées (sens, nombre de voyages décroissant, suite de gares),
   * avec des identifiants stables pour un même flux : `<route_id>:<sens>:<rang>`.
   */
  build(stationName: (id: StationId) => string): Map<string, Pattern[]> {
    const byRoute = new Map<string, Accumulator[]>();
    for (const acc of this.byKey.values()) {
      const list = byRoute.get(acc.routeId) ?? [];
      list.push(acc);
      byRoute.set(acc.routeId, list);
    }
    const result = new Map<string, Pattern[]>();
    for (const [routeId, list] of byRoute) {
      list.sort(
        (a, b) =>
          a.directionId - b.directionId ||
          b.tripCount - a.tripCount ||
          (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
      );
      const rank: [number, number] = [0, 0];
      result.set(
        routeId,
        list.map((acc) => ({
          id: `${routeId}:${acc.directionId}:${rank[acc.directionId]++}`,
          directionId: acc.directionId,
          headsign: mostFrequent(acc.headsigns) || stationName(acc.stationIds.at(-1) ?? ''),
          stationIds: acc.stationIds,
          segmentSeconds: acc.segments.map((h) => this.segmentSeconds(h)),
          tripCount: acc.tripCount,
        })),
      );
    }
    return result;
  }

  private segmentSeconds(histogram: Histogram): number {
    const median = histogram.median();
    if (median === null) {
      this.stats.fallbackSegments += 1;
      return FALLBACK_SEGMENT_SECONDS;
    }
    if (median < MIN_SEGMENT_SECONDS) {
      this.stats.clampedSegments += 1;
      return MIN_SEGMENT_SECONDS;
    }
    return Math.round(median);
  }
}

/** Valeur la plus fréquente ; à égalité, la première dans l'ordre alphabétique (déterminisme). */
function mostFrequent(counts: ReadonlyMap<string, number>): string {
  let best = '';
  let bestCount = -1;
  for (const [value, count] of counts) {
    if (count > bestCount || (count === bestCount && value < best)) {
      best = value;
      bestCount = count;
    }
  }
  return best;
}
