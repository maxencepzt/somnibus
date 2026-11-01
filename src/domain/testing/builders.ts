/**
 * Petits constructeurs de réseaux pour les tests du domaine.
 * Pas de fixture JSON : chaque test voit la géométrie qu'il manipule.
 */
import type { AudioRoute } from '../alarm/types';
import { offsetPoint } from '../geo/distance';
import type { GeoPoint } from '../geo/types';
import type { Line, Pattern, Station, StationId, TransitNetwork } from '../network/types';
import { planTrip } from '../planning/planTrip';
import type { TripPlan, WakeStopsBefore } from '../planning/types';
import type { EpochMs } from '../shared/time';
import type { LocationFix, LocationSource } from '../trigger/types';

/** Point de référence : place de la Nation. */
export const PARIS: GeoPoint = { lat: 48.848, lon: 2.3959 };

export const at = (eastMeters: number, northMeters = 0, origin: GeoPoint = PARIS): GeoPoint =>
  offsetPoint(origin, eastMeters, northMeters);

export const station = (id: StationId, position: GeoPoint, name: string = id): Station => ({
  id,
  name,
  position,
});

export interface PatternInput {
  readonly id: string;
  readonly stationIds: readonly StationId[];
  readonly directionId?: 0 | 1;
  readonly headsign?: string;
  /** Un nombre (même durée partout) ou la liste complète. */
  readonly segmentSeconds?: number | readonly number[];
  readonly tripCount?: number;
}

export const pattern = (input: PatternInput): Pattern => {
  const segments = input.segmentSeconds ?? 90;
  return {
    id: input.id,
    directionId: input.directionId ?? 0,
    headsign: input.headsign ?? input.stationIds[input.stationIds.length - 1] ?? input.id,
    stationIds: input.stationIds,
    segmentSeconds:
      typeof segments === 'number' ? input.stationIds.slice(1).map(() => segments) : segments,
    tripCount: input.tripCount ?? 100,
  };
};

/** La même desserte dans l'autre sens. */
export const reversed = (source: Pattern, id = `${source.id}-r`): Pattern => ({
  ...source,
  id,
  directionId: source.directionId === 0 ? 1 : 0,
  headsign: source.stationIds[0] ?? source.headsign,
  stationIds: [...source.stationIds].reverse(),
  segmentSeconds: [...source.segmentSeconds].reverse(),
});

export const line = (input: Partial<Line> & Pick<Line, 'id' | 'patterns'>): Line => ({
  shortName: input.id,
  longName: `Ligne ${input.id}`,
  mode: 'metro',
  color: '#FFCD00',
  textColor: '#000000',
  ...input,
});

export const network = (stations: readonly Station[], lines: readonly Line[]): TransitNetwork => ({
  schemaVersion: 1,
  generatedAt: '2026-11-01T00:00:00.000Z',
  source: {
    name: 'Tests',
    license: 'ODbL',
    licenseUrl: 'https://opendatacommons.org/licenses/odbl/',
    url: 'https://example.test',
    attribution: 'Données de test',
  },
  stations: Object.fromEntries(stations.map((s) => [s.id, s])),
  lines,
});

/** Stations alignées vers l'est, espacées régulièrement. */
export const stationsEastward = (
  ids: readonly StationId[],
  spacingMeters: number,
  origin: GeoPoint = PARIS,
): Station[] => ids.map((id, i) => station(id, at(i * spacingMeters, 0, origin)));

export const METRO_IDS = ['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7'] as const;

/** Métro « M » : 8 stations espacées de 700 m vers l'est, 90 s entre stations, deux sens. */
export const metroNetwork = (): TransitNetwork => {
  const stations = stationsEastward(METRO_IDS, 700);
  const forward = pattern({ id: 'M-0', stationIds: METRO_IDS, headsign: 'm7' });
  return network(stations, [line({ id: 'M', patterns: [forward, reversed(forward, 'M-1')] })]);
};

/**
 * RER « R » : tronc r0..r5 (2 km entre gares), puis deux branches
 * (a1..a3 au nord-est, b1..b2 au sud-est). Missions :
 * - R-omniA : omnibus vers a3 (150 s par interstation), 60 voyages ;
 * - R-directA : direct vers a3, saute r1, r3 et r4, 30 voyages ;
 * - R-omniB : omnibus vers b2, 40 voyages.
 */
export const rerNetwork = (): TransitNetwork => {
  const trunk = stationsEastward(['r0', 'r1', 'r2', 'r3', 'r4', 'r5'], 2_000);
  const branchA = [
    station('a1', at(11_500, 1_500)),
    station('a2', at(13_000, 3_000)),
    station('a3', at(14_500, 4_500)),
  ];
  const branchB = [station('b1', at(11_500, -1_500)), station('b2', at(13_000, -3_000))];
  const omniA = pattern({
    id: 'R-omniA',
    stationIds: ['r0', 'r1', 'r2', 'r3', 'r4', 'r5', 'a1', 'a2', 'a3'],
    segmentSeconds: 150,
    tripCount: 60,
  });
  const directA = pattern({
    id: 'R-directA',
    stationIds: ['r0', 'r2', 'r5', 'a1', 'a2', 'a3'],
    segmentSeconds: [240, 330, 150, 150, 150],
    tripCount: 30,
  });
  const omniB = pattern({
    id: 'R-omniB',
    stationIds: ['r0', 'r1', 'r2', 'r3', 'r4', 'r5', 'b1', 'b2'],
    segmentSeconds: 150,
    tripCount: 40,
  });
  return network(
    [...trunk, ...branchA, ...branchB],
    [
      line({
        id: 'R',
        mode: 'rer',
        color: '#5291CE',
        textColor: '#FFFFFF',
        patterns: [omniA, directA, omniB, reversed(omniA), reversed(directA), reversed(omniB)],
      }),
    ],
  );
};

/** Ligne du réseau de test ; échoue bruyamment si elle n'existe pas. */
export const lineOf = (net: TransitNetwork, id: string): Line => {
  const found = net.lines.find((l) => l.id === id);
  if (found === undefined) throw new Error(`Ligne de test inconnue : ${id}`);
  return found;
};

/** Lundi 2 novembre 2026, 7 h 30 UTC. */
export const T0 = 1_793_604_600_000;

/** Trajet m0 → m5 sur le métro de test (réveil à m4 par défaut), planifié à T0. */
export const metroPlan = (wakeStopsBefore: WakeStopsBefore = 1, now: EpochMs = T0): TripPlan => {
  const result = planTrip(
    metroNetwork(),
    {
      lineId: 'M',
      origin: { kind: 'station', stationId: 'm0' },
      destinationId: 'm5',
      wakeStopsBefore,
    },
    now,
  );
  if (!result.ok) throw new Error(`Plan de test invalide : ${result.error.code}`);
  return result.value;
};

export const fix = (
  position: GeoPoint,
  timestamp: EpochMs,
  accuracyMeters = 20,
  source: LocationSource = 'gps',
): LocationFix => ({ position, timestamp, accuracyMeters, source });

export const HEADPHONES: AudioRoute = { headphones: true, kind: 'bluetooth' };
export const NO_HEADPHONES: AudioRoute = { headphones: false, kind: 'none' };

/**
 * Desserte en lasso x → a → b → c → a → y (le tracé repasse par a).
 * Trajet x → y, réveil au second passage à a (index 4).
 */
export const lassoPlan = (now: EpochMs = T0): TripPlan => {
  const stations = [
    station('x', at(0)),
    station('a', at(1_000)),
    station('b', at(2_000)),
    station('c', at(1_500, 1_000)),
    station('y', at(1_000, -1_000)),
  ];
  const net = network(stations, [
    line({
      id: 'L',
      patterns: [pattern({ id: 'lasso', stationIds: ['x', 'a', 'b', 'c', 'a', 'y'] })],
    }),
  ]);
  const result = planTrip(
    net,
    {
      lineId: 'L',
      origin: { kind: 'station', stationId: 'x' },
      destinationId: 'y',
      wakeStopsBefore: 1,
    },
    now,
  );
  if (!result.ok) throw new Error(`Plan de test invalide : ${result.error.code}`);
  return result.value;
};
