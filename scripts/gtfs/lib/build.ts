import type { GeoPoint } from '../../../src/domain/geo/types';
import type {
  Line,
  Station,
  StationId,
  TransitMode,
  TransitNetwork,
} from '../../../src/domain/network/types';
import {
  DEFAULT_MIN_TRIPS,
  PatternAggregator,
  type AggregateStats,
  type TripStop,
} from './aggregate';
import { IDFM_GTFS_SOURCE } from './attribution';
import { lineColors } from './colors';
import { readCsv, type CsvRow, type CsvStats } from './csv';
import { ALL_MODES, classifyRoute } from './modes';
import type { GtfsSource } from './source';
import { parseGtfsTime } from './time';

export interface BuildOptions {
  readonly modes: readonly TransitMode[];
  /** Horodatage ISO écrit dans le réseau (injecté pour rendre la sortie reproductible). */
  readonly generatedAt: string;
  /** Seuil de voyages d'une desserte (défaut DEFAULT_MIN_TRIPS), voir PatternAggregator.build. */
  readonly minTrips?: number;
  /**
   * Lit `stop_times.txt` en mémoire (forme compacte, voyages retenus seulement) au lieu de le
   * supposer groupé par trip_id. Activé automatiquement si le fichier se révèle non groupé.
   */
  readonly unsorted?: boolean;
  readonly onProgress?: (message: string) => void;
}

export interface DroppedTrips {
  /** Voyage qui référence un arrêt absent de stops.txt (ou sans coordonnées). */
  readonly unknownStop: number;
  /** Voyage dont un stop_sequence est absent ou non entier. */
  readonly badSequence: number;
  /** Voyage de trips.txt sans aucune ligne dans stop_times.txt. */
  readonly withoutStopTimes: number;
}

export interface BuildStats {
  readonly routesByMode: Readonly<Record<TransitMode, number>>;
  readonly ignoredRoutes: number;
  /** Voyages de trips.txt appartenant aux lignes retenues. */
  readonly selectedTrips: number;
  readonly stopTimeRows: number;
  /** Lignes de stop_times ignorées car le train passe sans s'arrêter (pickup et drop_off = 1). */
  readonly passThroughRows: number;
  /** stop_times.txt n'était pas groupé par trip_id (lecture en mémoire). */
  readonly stopTimesUnsorted: boolean;
  /** Lignes au nombre de colonnes incorrect, par fichier (fichiers sans anomalie omis). */
  readonly malformedRows: Readonly<Record<string, number>>;
  readonly droppedTrips: DroppedTrips;
  readonly aggregate: Readonly<AggregateStats>;
  /** Gares parentes sans coordonnées, placées sur un de leurs quais. */
  readonly stationsWithQuayPosition: number;
  readonly sourceWarnings: readonly string[];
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

type DropReason = 'unknownStop' | 'badSequence';

/**
 * Arrêts d'un voyage en forme compacte : 4 nombres par arrêt (indice de gare, stop_sequence,
 * arrivée, départ ; -1 pour une heure absente). C'est ce qui est gardé en mémoire en mode non groupé.
 */
interface TripBuffer {
  readonly data: number[];
  dropped: DropReason | null;
}

interface StopTimesPass {
  readonly aggregator: PatternAggregator;
  readonly dropped: Record<DropReason, number>;
  readonly finalizedTrips: number;
  readonly rows: number;
  readonly passThroughRows: number;
  readonly malformedRows: number;
}

const REQUIRED_FILES = ['routes.txt', 'trips.txt', 'stops.txt', 'stop_times.txt'] as const;
const PROGRESS_EVERY = 1_000_000;
const SEQUENCE = /^\d+$/;

const field = (row: CsvRow, name: string) => row[name] ?? '';
const round5 = (x: number) => Math.round(x * 1e5) / 1e5;
const hasPosition = (s: { lat: number; lon: number }) =>
  Number.isFinite(s.lat) && Number.isFinite(s.lon);
const collator = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });

/**
 * Transforme un flux GTFS en réseau Somnibus.
 *
 * `stop_times.txt` est d'abord lu en flux, voyage par voyage, en supposant qu'il est groupé par
 * trip_id (supposé pour IDFM, à confirmer au premier passage). Si un voyage réapparaît plus loin,
 * le fichier est relu en gardant en mémoire, sous forme compacte, les seules lignes des voyages
 * retenus, puis agrégé.
 */
export async function buildNetwork(
  source: GtfsSource,
  options: BuildOptions,
): Promise<BuildResult> {
  const progress = options.onProgress ?? (() => undefined);
  for (const name of REQUIRED_FILES) {
    if (!source.has(name)) throw new Error(`fichier GTFS obligatoire absent : ${name}`);
  }
  const malformedRows: Record<string, number> = {};
  async function* rowsOf(name: string): AsyncGenerator<CsvRow> {
    const stats: CsvStats = { malformedRows: 0 };
    try {
      yield* readCsv(await source.open(name), stats);
    } finally {
      if (stats.malformedRows > 0) malformedRows[name] = stats.malformedRows;
    }
  }

  const feedVersion = await readFeedVersion();

  progress('routes.txt');
  const routesByMode = Object.fromEntries(ALL_MODES.map((m) => [m, 0])) as Record<
    TransitMode,
    number
  >;
  let ignoredRoutes = 0;
  const routes = new Map<string, RouteInfo>();
  for await (const row of rowsOf('routes.txt')) {
    const shortName = field(row, 'route_short_name');
    const longName = field(row, 'route_long_name');
    const mode = classifyRoute({ routeType: field(row, 'route_type'), shortName });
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
  for await (const row of rowsOf('trips.txt')) {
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
  for await (const row of rowsOf('stops.txt')) {
    stops.set(field(row, 'stop_id'), {
      name: field(row, 'stop_name'),
      lat: Number.parseFloat(field(row, 'stop_lat')),
      lon: Number.parseFloat(field(row, 'stop_lon')),
      locationType: field(row, 'location_type'),
      parent: field(row, 'parent_station'),
    });
  }
  const quayPositions = new Map<StationId, GeoPoint>();
  const stationOf = memoize((stopId: string) => resolveStation(stops, stopId, quayPositions));

  // Les gares sont internées en entiers pour garder les voyages en mémoire sous forme compacte.
  const stationIds: StationId[] = [];
  const stationIndex = new Map<StationId, number>();
  const indexOf = (id: StationId) => {
    let index = stationIndex.get(id);
    if (index === undefined) {
      index = stationIds.length;
      stationIds.push(id);
      stationIndex.set(id, index);
    }
    return index;
  };

  async function readStopTimes(buffered: boolean): Promise<StopTimesPass | 'unsorted'> {
    const aggregator = new PatternAggregator();
    const dropped: Record<DropReason, number> = { unknownStop: 0, badSequence: 0 };
    let finalizedTrips = 0;
    let rows = 0;
    let passThroughRows = 0;

    const finalize = (tripId: string, buffer: TripBuffer) => {
      finalizedTrips += 1;
      if (buffer.dropped) {
        dropped[buffer.dropped] += 1;
        return;
      }
      const info = trips.get(tripId) as TripInfo;
      const tripStops: TripStop[] = [];
      for (let i = 0; i < buffer.data.length; i += 4) {
        const [station, sequence, arrival, departure] = buffer.data.slice(i, i + 4) as [
          number,
          number,
          number,
          number,
        ];
        tripStops.push({
          stationId: stationIds[station] as StationId,
          sequence,
          arrival: arrival < 0 ? null : arrival,
          departure: departure < 0 ? null : departure,
        });
      }
      aggregator.add({ ...info, stops: tripStops });
    };

    const buffers = new Map<string, TripBuffer>();
    const finished = new Set<string>();
    let currentTripId: string | null = null;
    let current: TripBuffer = { data: [], dropped: null };

    const csv = { malformedRows: 0 };
    progress(
      buffered
        ? 'stop_times.txt (lecture en mémoire des voyages retenus)'
        : 'stop_times.txt (lecture en flux)',
    );
    for await (const row of readCsv(await source.open('stop_times.txt'), csv)) {
      rows += 1;
      if (rows % PROGRESS_EVERY === 0)
        progress(`stop_times.txt : ${rows / PROGRESS_EVERY} M lignes`);
      const tripId = field(row, 'trip_id');
      if (!trips.has(tripId)) continue;

      let buffer: TripBuffer;
      if (buffered) {
        buffer = buffers.get(tripId) ?? { data: [], dropped: null };
        buffers.set(tripId, buffer);
      } else {
        if (tripId !== currentTripId) {
          if (currentTripId !== null) {
            finalize(currentTripId, current);
            finished.add(currentTripId);
          }
          // Sortir de la boucle ferme le fichier (voir readCsv).
          if (finished.has(tripId)) return 'unsorted';
          currentTripId = tripId;
          current = { data: [], dropped: null };
        }
        buffer = current;
      }

      if (field(row, 'pickup_type') === '1' && field(row, 'drop_off_type') === '1') {
        passThroughRows += 1;
        continue;
      }
      if (buffer.dropped) continue;
      const stationId = stationOf(field(row, 'stop_id'));
      if (stationId === null) {
        buffer.dropped = 'unknownStop';
        continue;
      }
      const sequence = field(row, 'stop_sequence');
      if (!SEQUENCE.test(sequence)) {
        buffer.dropped = 'badSequence';
        continue;
      }
      buffer.data.push(
        indexOf(stationId),
        Number(sequence),
        parseGtfsTime(row.arrival_time) ?? -1,
        parseGtfsTime(row.departure_time) ?? -1,
      );
    }
    if (currentTripId !== null) finalize(currentTripId, current);
    for (const [tripId, buffer] of buffers) finalize(tripId, buffer);
    return {
      aggregator,
      dropped,
      finalizedTrips,
      rows,
      passThroughRows,
      malformedRows: csv.malformedRows,
    };
  }

  let pass = await readStopTimes(options.unsorted ?? false);
  const stopTimesUnsorted = pass === 'unsorted';
  if (pass === 'unsorted') {
    progress("stop_times.txt n'est pas groupé par trip_id : seconde lecture, en mémoire");
    pass = (await readStopTimes(true)) as StopTimesPass;
  }
  if (pass.malformedRows > 0) malformedRows['stop_times.txt'] = pass.malformedRows;

  const { aggregator } = pass;
  const patternsByRoute = aggregator.build({
    stationName: (id) => stops.get(id)?.name ?? id,
    minTrips: options.minTrips ?? DEFAULT_MIN_TRIPS,
  });

  const lines: Line[] = [];
  const stations: Record<StationId, Station> = {};
  const usedStations = new Set<StationId>();
  for (const [routeId, patterns] of patternsByRoute) {
    const route = routes.get(routeId) as RouteInfo;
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
  let stationsWithQuayPosition = 0;
  for (const id of [...usedStations].sort()) {
    const stop = stops.get(id) as StopInfo;
    let position: GeoPoint = { lat: stop.lat, lon: stop.lon };
    if (!hasPosition(stop)) {
      position = quayPositions.get(id) as GeoPoint;
      stationsWithQuayPosition += 1;
    }
    stations[id] = {
      id,
      name: stop.name,
      position: { lat: round5(position.lat), lon: round5(position.lon) },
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
      stopTimeRows: pass.rows,
      passThroughRows: pass.passThroughRows,
      stopTimesUnsorted,
      malformedRows,
      droppedTrips: {
        ...pass.dropped,
        withoutStopTimes: trips.size - pass.finalizedTrips,
      },
      aggregate: aggregator.stats,
      stationsWithQuayPosition,
      sourceWarnings: source.warnings,
    },
  };

  async function readFeedVersion(): Promise<string | undefined> {
    if (!source.has('feed_info.txt')) return undefined;
    for await (const row of rowsOf('feed_info.txt')) {
      const version = field(row, 'feed_version');
      if (version) return version;
    }
    return undefined;
  }
}

/**
 * Gare d'un arrêt : on remonte `parent_station` jusqu'à un arrêt `location_type=1`, ou l'arrêt
 * lui-même s'il n'a pas de parent (arrêts de tram ou de bus isolés).
 *
 * L'identifiant de gare est donc la zone d'arrêt parente IDFM telle qu'elle figure dans
 * `parent_station` (forme supposée `IDFM:NNNNN`, comme dans la fixture ; le format réel, par
 * exemple `IDFM:monomodalStopPlace:NNNNN`, est à vérifier au premier passage sur le vrai flux).
 *
 * Si la gare n'a pas de coordonnées, elle prend celles du premier quai rencontré (`quayPositions`).
 * Renvoie null si ni la gare ni le quai n'en ont, ou si l'arrêt est inconnu.
 */
function resolveStation(
  stops: ReadonlyMap<string, StopInfo>,
  stopId: string,
  quayPositions: Map<StationId, GeoPoint>,
): StationId | null {
  const quay = stops.get(stopId);
  if (!quay) return null;
  let id = stopId;
  let stop = quay;
  for (let depth = 0; depth < 4 && stop.locationType !== '1' && stop.parent; depth++) {
    const parent = stops.get(stop.parent);
    if (!parent) break;
    id = stop.parent;
    stop = parent;
  }
  if (hasPosition(stop)) return id;
  if (!hasPosition(quay)) return quayPositions.has(id) ? id : null;
  if (!quayPositions.has(id)) quayPositions.set(id, { lat: quay.lat, lon: quay.lon });
  return id;
}

function memoize<T>(fn: (key: string) => T): (key: string) => T {
  const cache = new Map<string, T>();
  return (key) => {
    if (!cache.has(key)) cache.set(key, fn(key));
    return cache.get(key) as T;
  };
}
