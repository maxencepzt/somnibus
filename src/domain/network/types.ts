import type { GeoPoint } from '../geo/types';

/**
 * Gare : zone d'arrêt parente IDFM telle qu'elle figure dans `parent_station` du GTFS
 * (format exact à vérifier au premier passage du script). La fixture de démonstration utilise
 * les zones de correspondance du référentiel des gares, ex. "IDFM:71517".
 */
export type StationId = string;

/** Ligne IDFM, ex. "IDFM:C01371". */
export type LineId = string;

export type TransitMode = 'metro' | 'rer' | 'train' | 'tram' | 'bus';

export interface Station {
  readonly id: StationId;
  readonly name: string;
  readonly position: GeoPoint;
}

/**
 * Une desserte : suite ordonnée de stations effectivement desservies par un ensemble de voyages.
 * Une ligne à branches ou à missions (RER) a plusieurs dessertes par sens.
 */
export interface Pattern {
  readonly id: string;
  readonly directionId: 0 | 1;
  /** Destination affichée sur les trains, ex. "La Défense". */
  readonly headsign: string;
  readonly stationIds: readonly StationId[];
  /** Temps de parcours médian entre stations consécutives, en secondes. Longueur = stationIds.length - 1. */
  readonly segmentSeconds: readonly number[];
  /** Nombre de voyages observés pour cette desserte (poids). */
  readonly tripCount: number;
}

export interface Line {
  readonly id: LineId;
  /** "1", "B", "T3a"… */
  readonly shortName: string;
  readonly longName: string;
  readonly mode: TransitMode;
  /** Couleur officielle, "#RRGGBB". */
  readonly color: string;
  /** Couleur du texte sur la couleur de ligne, "#RRGGBB". */
  readonly textColor: string;
  readonly patterns: readonly Pattern[];
}

export interface NetworkSource {
  readonly name: string;
  readonly license: string;
  readonly licenseUrl: string;
  readonly url: string;
  /** Texte d'attribution à afficher dans l'app. */
  readonly attribution: string;
  readonly feedVersion?: string;
}

export interface TransitNetwork {
  readonly schemaVersion: 1;
  /** ISO 8601. */
  readonly generatedAt: string;
  readonly source: NetworkSource;
  readonly stations: Readonly<Record<StationId, Station>>;
  readonly lines: readonly Line[];
}
