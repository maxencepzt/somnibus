import { err, ok, type Result } from '../shared/result';
import type { TransitMode, TransitNetwork } from './types';

const MODES: readonly TransitMode[] = ['metro', 'rer', 'train', 'tram', 'bus'];
const COLOR = /^#[0-9A-Fa-f]{6}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
/** Borne de plausibilité d'un temps entre deux gares consécutives (2 h). */
export const MAX_SEGMENT_SECONDS = 7200;

const SOURCE_FIELDS = ['name', 'license', 'licenseUrl', 'url', 'attribution'] as const;

type Obj = Record<string, unknown>;

const isObject = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

const show = (v: unknown): string => (typeof v === 'string' ? JSON.stringify(v) : String(v));

const isNonEmptyString = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

/**
 * Vérifie qu'une valeur inconnue (JSON chargé depuis un asset ou produit par le script GTFS)
 * respecte le contrat `TransitNetwork`. Renvoie toutes les erreurs trouvées, avec leur chemin.
 */
export function validateNetwork(input: unknown): Result<TransitNetwork, string[]> {
  if (!isObject(input)) return err(['racine : un objet est attendu']);

  const errors: string[] = [];
  const report = (path: string, message: string) => errors.push(`${path} : ${message}`);

  const requireNonEmpty = (obj: Obj, key: string, path: string) => {
    if (!isNonEmptyString(obj[key])) report(path, 'chaîne non vide attendue');
  };
  const requireString = (obj: Obj, key: string, path: string) => {
    if (typeof obj[key] !== 'string') report(path, 'chaîne attendue');
  };

  if (input.schemaVersion !== 1) {
    report('schemaVersion', `1 attendu, reçu ${show(input.schemaVersion)}`);
  }

  if (typeof input.generatedAt !== 'string' || !ISO_DATE.test(input.generatedAt)) {
    report('generatedAt', `date ISO 8601 attendue, reçu ${show(input.generatedAt)}`);
  }

  validateSource(input.source);

  const stationIds = validateStations(input.stations);

  if (!Array.isArray(input.lines)) {
    report('lines', 'un tableau est attendu');
  } else if (input.lines.length === 0) {
    report('lines', 'au moins une ligne attendue');
  } else {
    const lineIds = new Set<string>();
    const patternIds = new Set<string>();
    input.lines.forEach((line: unknown, i: number) =>
      validateLine(line, `lines[${i}]`, lineIds, patternIds),
    );
  }

  return errors.length === 0 ? ok(input as unknown as TransitNetwork) : err(errors);

  function validateSource(source: unknown) {
    if (!isObject(source)) {
      report('source', 'un objet est attendu');
      return;
    }
    for (const key of SOURCE_FIELDS) requireNonEmpty(source, key, `source.${key}`);
    if (source.feedVersion !== undefined && typeof source.feedVersion !== 'string') {
      report('source.feedVersion', 'chaîne attendue');
    }
  }

  function validateStations(stations: unknown): ReadonlySet<string> {
    const ids = new Set<string>();
    if (!isObject(stations)) {
      report('stations', 'un objet est attendu');
      return ids;
    }
    if (Object.keys(stations).length === 0) report('stations', 'au moins une gare attendue');
    for (const [key, station] of Object.entries(stations)) {
      ids.add(key);
      const path = `stations[${JSON.stringify(key)}]`;
      if (!isObject(station)) {
        report(path, 'un objet est attendu');
        continue;
      }
      if (station.id !== key)
        report(`${path}.id`, `doit valoir ${show(key)}, reçu ${show(station.id)}`);
      requireNonEmpty(station, 'name', `${path}.name`);
      validatePosition(station.position, `${path}.position`);
    }
    return ids;
  }

  function validatePosition(position: unknown, path: string) {
    if (!isObject(position)) {
      report(path, 'un objet est attendu');
      return;
    }
    const { lat, lon } = position;
    if (typeof lat !== 'number' || !(lat >= -90 && lat <= 90)) {
      report(`${path}.lat`, `nombre entre -90 et 90 attendu, reçu ${show(lat)}`);
    }
    if (typeof lon !== 'number' || !(lon >= -180 && lon <= 180)) {
      report(`${path}.lon`, `nombre entre -180 et 180 attendu, reçu ${show(lon)}`);
    }
  }

  function validateLine(
    line: unknown,
    path: string,
    lineIds: Set<string>,
    patternIds: Set<string>,
  ) {
    if (!isObject(line)) {
      report(path, 'un objet est attendu');
      return;
    }
    if (!isNonEmptyString(line.id)) {
      report(`${path}.id`, 'chaîne non vide attendue');
    } else if (lineIds.has(line.id)) {
      report(`${path}.id`, `identifiant de ligne en double ${show(line.id)}`);
    } else {
      lineIds.add(line.id);
    }
    requireString(line, 'shortName', `${path}.shortName`);
    requireString(line, 'longName', `${path}.longName`);
    if (!MODES.includes(line.mode as TransitMode)) {
      report(`${path}.mode`, `un de ${MODES.join(', ')} attendu, reçu ${show(line.mode)}`);
    }
    for (const key of ['color', 'textColor'] as const) {
      const value = line[key];
      if (typeof value !== 'string' || !COLOR.test(value)) {
        report(`${path}.${key}`, `couleur "#RRGGBB" attendue, reçu ${show(value)}`);
      }
    }
    if (!Array.isArray(line.patterns)) {
      report(`${path}.patterns`, 'un tableau est attendu');
    } else if (line.patterns.length === 0) {
      report(`${path}.patterns`, 'au moins une desserte attendue');
    } else {
      line.patterns.forEach((pattern: unknown, j: number) =>
        validatePattern(pattern, `${path}.patterns[${j}]`, patternIds),
      );
    }
  }

  function validatePattern(pattern: unknown, path: string, patternIds: Set<string>) {
    if (!isObject(pattern)) {
      report(path, 'un objet est attendu');
      return;
    }
    if (!isNonEmptyString(pattern.id)) {
      report(`${path}.id`, 'chaîne non vide attendue');
    } else if (patternIds.has(pattern.id)) {
      report(`${path}.id`, `identifiant de desserte en double ${show(pattern.id)}`);
    } else {
      patternIds.add(pattern.id);
    }
    if (pattern.directionId !== 0 && pattern.directionId !== 1) {
      report(`${path}.directionId`, `0 ou 1 attendu, reçu ${show(pattern.directionId)}`);
    }
    requireString(pattern, 'headsign', `${path}.headsign`);
    if (!Number.isInteger(pattern.tripCount) || (pattern.tripCount as number) < 1) {
      report(`${path}.tripCount`, `entier >= 1 attendu, reçu ${show(pattern.tripCount)}`);
    }

    const stops = pattern.stationIds;
    if (!Array.isArray(stops)) {
      report(`${path}.stationIds`, 'un tableau est attendu');
      return;
    }
    if (stops.length < 2) {
      report(`${path}.stationIds`, `au moins 2 stations attendues, reçu ${stops.length}`);
    }
    const seenAt = new Map<string, number>();
    stops.forEach((id: unknown, k: number) => {
      const at = `${path}.stationIds[${k}]`;
      if (typeof id !== 'string') return report(at, 'identifiant de station (chaîne) attendu');
      if (!stationIds.has(id)) report(at, `station inconnue ${show(id)}`);
      const first = seenAt.get(id);
      // Une desserte en boucle (A B C B D) rendrait ambiguë la position d'une gare.
      if (first !== undefined) report(at, `station déjà desservie à l’index ${first} ${show(id)}`);
      else seenAt.set(id, k);
    });

    const segments = pattern.segmentSeconds;
    if (!Array.isArray(segments)) {
      report(`${path}.segmentSeconds`, 'un tableau est attendu');
      return;
    }
    if (segments.length !== Math.max(stops.length - 1, 0)) {
      report(
        `${path}.segmentSeconds`,
        `longueur ${stops.length - 1} attendue (stationIds.length - 1), reçu ${segments.length}`,
      );
    }
    segments.forEach((s: unknown, k: number) => {
      if (typeof s !== 'number' || !(s > 0 && s <= MAX_SEGMENT_SECONDS)) {
        report(
          `${path}.segmentSeconds[${k}]`,
          `durée > 0 et <= ${MAX_SEGMENT_SECONDS} s attendue, reçu ${show(s)}`,
        );
      }
    });
  }
}
