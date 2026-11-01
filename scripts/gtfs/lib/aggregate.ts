import type { Pattern, StationId } from '../../../src/domain/network/types';
import { MAX_SEGMENT_SECONDS } from '../../../src/domain/network/validate';
import { Histogram } from './median';

/** Durée plancher d'un segment : les horaires à la minute donnent parfois 0 s entre deux gares. */
export const MIN_SEGMENT_SECONDS = 30;
/** Durée de repli quand aucun voyage ne donne d'heure exploitable pour un segment. */
export const FALLBACK_SEGMENT_SECONDS = 60;
/** Une desserte doit compter au moins ce nombre de voyages pour être gardée (option --min-trips). */
export const DEFAULT_MIN_TRIPS = 2;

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
  /** Voyages rattachés à une desserte. */
  aggregatedTrips: number;
  /** Voyages écartés car ils desservent moins de deux gares distinctes. */
  shortTrips: number;
  /** Voyages écartés car ils repassent par une gare déjà desservie (boucle A B C B D). */
  loopTrips: number;
  /** Écarts négatifs entre deux arrivées (données incohérentes), ignorés. */
  negativeSegments: number;
  /** Écarts supérieurs à MAX_SEGMENT_SECONDS, ignorés comme invraisemblables. */
  longObservations: number;
  /** Segments sans aucune observation, remplacés par FALLBACK_SEGMENT_SECONDS. */
  fallbackSegments: number;
  /** Segments dont la médiane était sous MIN_SEGMENT_SECONDS. */
  clampedSegments: number;
  /** Dessertes écartées : un segment n'avait que des écarts invraisemblables. */
  longSegmentPatterns: number;
  /** Dessertes écartées car trop rares (moins de minTrips voyages). */
  rarePatterns: number;
  /** Voyages des dessertes rares écartées. */
  rarePatternTrips: number;
  /** Dessertes dont la girouette n'était le nom d'aucune gare : remplacée par le terminus. */
  terminusHeadsigns: number;
}

export interface BuildPatternsOptions {
  readonly stationName: (id: StationId) => string;
  /**
   * Seuil de voyages en dessous duquel une desserte est écartée (travaux, voyages isolés).
   * La desserte la plus fréquente de chaque sens est toujours gardée.
   */
  readonly minTrips: number;
}

interface Accumulator {
  readonly routeId: string;
  readonly directionId: 0 | 1;
  readonly stationIds: readonly StationId[];
  readonly key: string;
  readonly segments: Histogram[];
  readonly rejectedLong: boolean[];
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

/** Forme comparable d'un nom : minuscules, sans accents ni ponctuation. */
const normalizeName = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Vrai si la girouette désigne une gare de la desserte (« La Défense » pour « La Défense (Grande
 * Arche) »). Les codes mission du RER (« KOHL », « SOSO ») ne désignent aucune gare.
 */
function namesAStation(headsign: string, stationNames: readonly string[]): boolean {
  const h = normalizeName(headsign);
  if (h.length === 0) return false;
  return stationNames.some((name) => {
    const s = normalizeName(name);
    return s === h || s.startsWith(`${h} `) || h.startsWith(`${s} `);
  });
}

/**
 * Regroupe les voyages en dessertes (même ligne, même sens, même suite de gares) et accumule,
 * pour chaque segment, l'histogramme des durées observées.
 */
export class PatternAggregator {
  private readonly byKey = new Map<string, Accumulator>();
  readonly stats: AggregateStats = {
    aggregatedTrips: 0,
    shortTrips: 0,
    loopTrips: 0,
    negativeSegments: 0,
    longObservations: 0,
    fallbackSegments: 0,
    clampedSegments: 0,
    longSegmentPatterns: 0,
    rarePatterns: 0,
    rarePatternTrips: 0,
    terminusHeadsigns: 0,
  };

  /** Ajoute un voyage ; renvoie faux s'il est écarté (trop court ou en boucle). */
  add(trip: TripInput): boolean {
    const { stationIds, arrivals } = collapseStops(trip.stops);
    if (stationIds.length < 2) {
      this.stats.shortTrips += 1;
      return false;
    }
    if (new Set(stationIds).size !== stationIds.length) {
      this.stats.loopTrips += 1;
      return false;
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
        rejectedLong: stationIds.slice(1).map(() => false),
        headsigns: new Map(),
        tripCount: 0,
      };
      this.byKey.set(key, acc);
    }
    this.stats.aggregatedTrips += 1;
    acc.tripCount += 1;
    acc.headsigns.set(trip.headsign, (acc.headsigns.get(trip.headsign) ?? 0) + 1);
    const { segments, rejectedLong } = acc;
    segments.forEach((histogram, i) => {
      const from = arrivals[i];
      const to = arrivals[i + 1];
      if (from === null || from === undefined || to === null || to === undefined) return;
      if (to < from) {
        this.stats.negativeSegments += 1;
      } else if (to - from > MAX_SEGMENT_SECONDS) {
        this.stats.longObservations += 1;
        rejectedLong[i] = true;
      } else {
        histogram.add(to - from);
      }
    });
    return true;
  }

  /**
   * Dessertes par route_id, triées (sens, nombre de voyages décroissant, suite de gares),
   * avec des identifiants stables pour un même flux : `<route_id>:<sens>:<rang>`.
   */
  build({ stationName, minTrips }: BuildPatternsOptions): Map<string, Pattern[]> {
    const byRoute = new Map<string, Accumulator[]>();
    for (const acc of this.byKey.values()) {
      if (acc.segments.some((h, i) => h.count === 0 && acc.rejectedLong[i])) {
        this.stats.longSegmentPatterns += 1;
        continue;
      }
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
      const patterns: Pattern[] = [];
      for (const acc of list) {
        const isMostFrequent = rank[acc.directionId] === 0;
        if (!isMostFrequent && acc.tripCount < minTrips) {
          this.stats.rarePatterns += 1;
          this.stats.rarePatternTrips += acc.tripCount;
          continue;
        }
        patterns.push({
          id: `${routeId}:${acc.directionId}:${rank[acc.directionId]++}`,
          directionId: acc.directionId,
          headsign: this.headsign(acc, stationName),
          stationIds: acc.stationIds,
          segmentSeconds: acc.segments.map((h) => this.segmentSeconds(h)),
          tripCount: acc.tripCount,
        });
      }
      result.set(routeId, patterns);
    }
    return result;
  }

  /** Girouette la plus fréquente si elle nomme une gare de la desserte, sinon nom du terminus. */
  private headsign(acc: Accumulator, stationName: (id: StationId) => string): string {
    const names = acc.stationIds.map(stationName);
    const candidate = mostFrequent(acc.headsigns);
    if (namesAStation(candidate, names)) return candidate;
    this.stats.terminusHeadsigns += 1;
    return names[names.length - 1] as string;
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
