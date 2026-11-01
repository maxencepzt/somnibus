import { haversineMeters } from '../geo/distance';
import type { GeoPoint, Meters } from '../geo/types';
import type { Line, LineId, Pattern, Station, StationId, TransitNetwork } from './types';

export function findLine(network: TransitNetwork, lineId: LineId): Line | undefined {
  return network.lines.find((line) => line.id === lineId);
}

/** Dessertes triées de la plus représentative à la moins représentative. */
const byWeight = (patterns: readonly Pattern[]): Pattern[] =>
  [...patterns].sort(
    (a, b) =>
      b.tripCount - a.tripCount ||
      b.stationIds.length - a.stationIds.length ||
      a.id.localeCompare(b.id),
  );

/**
 * Stations d'une ligne dans un sens : union ordonnée des dessertes de ce sens.
 * Tri topologique des enchaînements observés ; entre deux branches, la plus fréquentée d'abord.
 * Des dessertes incohérentes (cycle) ne font pas échouer : on continue par ordre d'apparition.
 */
export function lineStationIds(line: Line, directionId: 0 | 1): readonly StationId[] {
  const patterns = byWeight(line.patterns.filter((p) => p.directionId === directionId));
  const rank = new Map<StationId, number>();
  const successors = new Map<StationId, Set<StationId>>();
  const inDegree = new Map<StationId, number>();

  for (const p of patterns) {
    p.stationIds.forEach((id, i) => {
      if (!rank.has(id)) {
        rank.set(id, rank.size);
        successors.set(id, new Set());
        inDegree.set(id, 0);
      }
      const previous = i > 0 ? p.stationIds[i - 1] : undefined;
      if (previous !== undefined && previous !== id) {
        const next = successors.get(previous) as Set<StationId>;
        if (!next.has(id)) {
          next.add(id);
          inDegree.set(id, (inDegree.get(id) as number) + 1);
        }
      }
    });
  }

  const remaining = new Set(rank.keys());
  const ordered: StationId[] = [];
  const byRank = (a: StationId, b: StationId) => (rank.get(a) as number) - (rank.get(b) as number);
  while (remaining.size > 0) {
    const candidates = [...remaining].sort(byRank);
    const next = candidates.find((id) => inDegree.get(id) === 0) ?? (candidates[0] as StationId);
    remaining.delete(next);
    ordered.push(next);
    for (const successor of successors.get(next) as Set<StationId>) {
      inDegree.set(successor, (inDegree.get(successor) as number) - 1);
    }
  }
  return ordered;
}

/**
 * Toutes les stations de la ligne dans l'ordre du sens 0, y compris celles desservies
 * dans un seul sens (boucle de la 7bis ou de la 10, RER C) : les dessertes du sens 1
 * sont retournées et fusionnées avec celles du sens 0.
 */
export function lineStations(line: Line): readonly StationId[] {
  const forward = line.patterns.filter((p) => p.directionId === 0);
  const backward = line.patterns
    .filter((p) => p.directionId === 1)
    .map((p) => ({
      ...p,
      directionId: 0 as const,
      stationIds: [...p.stationIds].reverse(),
      segmentSeconds: [...p.segmentSeconds].reverse(),
    }));
  return lineStationIds({ ...line, patterns: [...forward, ...backward] }, 0);
}

/** Toutes les stations desservies par la ligne, tous sens confondus. */
export function lineStationSet(line: Line): ReadonlySet<StationId> {
  return new Set(line.patterns.flatMap((p) => p.stationIds));
}

export function lineServesStation(line: Line, stationId: StationId): boolean {
  return line.patterns.some((p) => p.stationIds.includes(stationId));
}

/** Dessertes qui passent par l'origine puis, plus loin, par la destination. */
export function patternsServing(
  line: Line,
  originId: StationId,
  destinationId: StationId,
): readonly Pattern[] {
  return line.patterns.filter((p) => {
    const from = p.stationIds.indexOf(originId);
    return from !== -1 && p.stationIds.indexOf(destinationId, from + 1) !== -1;
  });
}

export interface NearestStation {
  readonly station: Station;
  readonly distanceMeters: Meters;
}

/** Station de la ligne la plus proche d'une position (stations absentes du réseau ignorées). */
export function nearestLineStation(
  network: TransitNetwork,
  line: Line,
  position: GeoPoint,
): NearestStation | null {
  let best: NearestStation | null = null;
  for (const id of lineStationSet(line)) {
    const station = network.stations[id];
    if (station === undefined) continue;
    const distanceMeters = haversineMeters(position, station.position);
    if (best === null || distanceMeters < best.distanceMeters) best = { station, distanceMeters };
  }
  return best;
}
