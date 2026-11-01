import type {
  Line,
  Station,
  StationId,
  TransitMode,
  TransitNetwork,
} from '../../../src/domain/network/types';
import { PatternAggregator, type AggregateStats, type TripStop } from './aggregate';
import { IDFM_GTFS_SOURCE } from './attribution';
import { lineColors } from './colors';
import { readCsv, type CsvRow } from './csv';
import { ALL_MODES, classifyRoute } from './modes';
import type { GtfsSource } from './source';
import { parseGtfsTime } from './time';

export interface BuildOptions {
  readonly modes: readonly TransitMode[];
  /** Horodatage ISO écrit dans le réseau (injecté pour rendre la sortie reproductible). */
  readonly generatedAt: string;
  readonly onProgress?: (message: string) => void;
}

export interface BuildStats {
  readonly routesByMode: Readonly<Record<TransitMode, number>>;
  readonly ignoredRoutes: number;
  readonly selectedTrips: number;
  readonly stopTimeRows: number;
  readonly unknownStops: number;
  readonly aggregate: Readonly<AggregateStats>;
}

export interface BuildResult {
  readonly network: TransitNetwork;
  readonly stats: BuildStats;
}

interface RouteInfo {
  readonly id: string;
  readonly shortName: string;
  readonly longName: string;
  readonly mode: TransitMode;
  readonly color: string;
  readonly textColor: string;
}

interface TripInfo {
  readonly routeId: string;
  readonly directionId: 0 | 1;
  readonly headsign: string;
}

interface StopInfo {
  readonly name: string;
  readonly lat: number;
  readonly lon: number;
  readonly locationType: string;
  readonly parent: string;
}

const REQUIRED_FILES = ['routes.txt', 'trips.txt', 'stops.txt', 'stop_times.txt'] as const;
const PROGRESS_EVERY = 1_000_000;

const field = (row: CsvRow, name: string) => row[name] ?? '';
const round5 = (x: number) => Math.round(x * 1e5) / 1e5;
const collator = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });

async function* rowsOf(source: GtfsSource, name: string): AsyncGenerator<CsvRow> {
  yield* readCsv(await source.open(name));
}

/**
 * Transforme un flux GTFS en réseau Somnibus. `stop_times.txt` est lu en flux, voyage par voyage :
 * il doit être groupé par trip_id (c'est le cas des exports IDFM et de la quasi-totalité des flux).
 */
export async function buildNetwork(
  source: GtfsSource,
  options: BuildOptions,
): Promise<BuildResult> {
  const progress = options.onProgress ?? (() => undefined);
  for (const name of REQUIRED_FILES) {
    if (!source.has(name)) throw new Error(`fichier GTFS obligatoire absent : ${name}`);
  }

  const feedVersion = await readFeedVersion(source);

  progress('routes.txt');
  const routesByMode = Object.fromEntries(ALL_MODES.map((m) => [m, 0])) as Record<
    TransitMode,
    number
  >;
  let ignoredRoutes = 0;
  const routes = new Map<string, RouteInfo>();
  for await (const row of rowsOf(source, 'routes.txt')) {
    const shortName = field(row, 'route_short_name');
    const longName = field(row, 'route_long_name');
    const mode = classifyRoute({ routeType: field(row, 'route_type'), shortName, longName });
    if (!mode || !options.modes.includes(mode)) {
      ignoredRoutes += 1;
      continue;
    }
    const id = field(row, 'route_id');
    routes.set(id, {
      id,
      shortName: shortName || longName || id,
      longName,
      mode,
      ...lineColors(row.route_color, row.route_text_color, mode),
    });
  }

  progress('trips.txt');
  const trips = new Map<string, TripInfo>();
  for await (const row of rowsOf(source, 'trips.txt')) {
    const routeId = field(row, 'route_id');
    if (!routes.has(routeId)) continue;
    trips.set(field(row, 'trip_id'), {
      routeId,
      directionId: field(row, 'direction_id') === '1' ? 1 : 0,
      headsign: field(row, 'trip_headsign'),
    });
  }

  progress('stops.txt');
  const stops = new Map<string, StopInfo>();
  for await (const row of rowsOf(source, 'stops.txt')) {
    stops.set(field(row, 'stop_id'), {
      name: field(row, 'stop_name'),
      lat: Number.parseFloat(field(row, 'stop_lat')),
      lon: Number.parseFloat(field(row, 'stop_lon')),
      locationType: field(row, 'location_type'),
      parent: field(row, 'parent_station'),
    });
  }
  const stationOf = memoize((stopId: string) => resolveStation(stops, stopId));

  progress('stop_times.txt (lecture en flux)');
  const aggregator = new PatternAggregator();
  const finished = new Set<string>();
  let currentTripId: string | null = null;
  let buffer: TripStop[] = [];
  let bufferValid = true;
  let stopTimeRows = 0;
  let unknownStops = 0;

  const flush = () => {
    if (currentTripId === null) return;
    const info = trips.get(currentTripId);
    if (info && bufferValid) aggregator.add({ ...info, stops: buffer });
    finished.add(currentTripId);
    buffer = [];
    bufferValid = true;
  };

  for await (const row of rowsOf(source, 'stop_times.txt')) {
    stopTimeRows += 1;
    if (stopTimeRows % PROGRESS_EVERY === 0) {
      progress(`stop_times.txt : ${stopTimeRows / PROGRESS_EVERY} M lignes`);
    }
    const tripId = field(row, 'trip_id');
    if (!trips.has(tripId)) continue;
    if (tripId !== currentTripId) {
      flush();
      if (finished.has(tripId)) {
        throw new Error(
          `stop_times.txt n'est pas groupé par trip_id (le voyage ${tripId} réapparaît plus loin) : ` +
            'trie le fichier par trip_id avant de relancer le script.',
        );
      }
      currentTripId = tripId;
    }
    const stationId = stationOf(field(row, 'stop_id'));
    if (stationId === null) {
      unknownStops += 1;
      bufferValid = false;
      continue;
    }
    buffer.push({
      stationId,
      sequence: Number.parseInt(field(row, 'stop_sequence'), 10),
      arrival: parseGtfsTime(row.arrival_time),
      departure: parseGtfsTime(row.departure_time),
    });
  }
  flush();

  const patternsByRoute = aggregator.build((id) => stops.get(id)?.name ?? id);

  const lines: Line[] = [];
  const stations: Record<StationId, Station> = {};
  const usedStations = new Set<StationId>();
  for (const [routeId, patterns] of patternsByRoute) {
    const route = routes.get(routeId);
    /* istanbul ignore next -- les dessertes ne viennent que de routes retenues */
    if (!route) continue;
    lines.push({ ...route, patterns });
    routesByMode[route.mode] += 1;
    for (const p of patterns) p.stationIds.forEach((id) => usedStations.add(id));
  }
  lines.sort(
    (a, b) =>
      ALL_MODES.indexOf(a.mode) - ALL_MODES.indexOf(b.mode) ||
      collator.compare(a.shortName, b.shortName) ||
      (a.id < b.id ? -1 : 1),
  );
  for (const id of [...usedStations].sort()) {
    const stop = stops.get(id);
    /* istanbul ignore next -- une gare résolue existe toujours dans stops.txt */
    if (!stop) continue;
    stations[id] = {
      id,
      name: stop.name,
      position: { lat: round5(stop.lat), lon: round5(stop.lon) },
    };
  }

  const network: TransitNetwork = {
    schemaVersion: 1,
    generatedAt: options.generatedAt,
    source: { ...IDFM_GTFS_SOURCE, ...(feedVersion ? { feedVersion } : {}) },
    stations,
    lines,
  };

  return {
    network,
    stats: {
      routesByMode,
      ignoredRoutes,
      selectedTrips: trips.size,
      stopTimeRows,
      unknownStops,
      aggregate: aggregator.stats,
    },
  };
}

async function readFeedVersion(source: GtfsSource): Promise<string | undefined> {
  if (!source.has('feed_info.txt')) return undefined;
  for await (const row of rowsOf(source, 'feed_info.txt')) {
    const version = field(row, 'feed_version');
    if (version) return version;
  }
  return undefined;
}

/**
 * Remonte de quai en zone d'arrêt : la gare d'un arrêt est son ancêtre `location_type=1`,
 * ou l'arrêt lui-même s'il n'a pas de parent (arrêts de tram ou de bus isolés).
 */
function resolveStation(stops: ReadonlyMap<string, StopInfo>, stopId: string): StationId | null {
  let id = stopId;
  let stop = stops.get(id);
  if (!stop) return null;
  for (let depth = 0; depth < 4 && stop.locationType !== '1' && stop.parent; depth++) {
    const parent = stops.get(stop.parent);
    if (!parent) break;
    id = stop.parent;
    stop = parent;
  }
  return Number.isFinite(stop.lat) && Number.isFinite(stop.lon) ? id : null;
}

function memoize<T>(fn: (key: string) => T): (key: string) => T {
  const cache = new Map<string, T>();
  return (key) => {
    if (!cache.has(key)) cache.set(key, fn(key));
    return cache.get(key) as T;
  };
}
