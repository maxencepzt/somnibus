import { haversineMeters } from './distance';
import { projectOnSegment } from './projection';
import type { GeoPoint, Meters } from './types';

export interface PolylineLocation {
  /** Index du segment [segmentIndex, segmentIndex + 1] le plus proche. */
  readonly segmentIndex: number;
  /** Position sur ce segment, 0..1. */
  readonly t: number;
  /** Index fractionnaire le long de la polyligne (segmentIndex + t). */
  readonly index: number;
  readonly point: GeoPoint;
  readonly distanceMeters: Meters;
}

/**
 * Localise `p` sur la polyligne formée par `points`, en ne regardant que les segments
 * à partir de `fromIndex` (la progression ne recule jamais) et au plus `maxSegments`
 * segments au-delà (une ligne en boucle ou en lasso repasse près des mêmes endroits).
 * En cas d'égalité, le segment le plus proche du départ l'emporte.
 */
export function locateOnPolyline(
  points: readonly GeoPoint[],
  p: GeoPoint,
  fromIndex = 0,
  maxSegments = Infinity,
): PolylineLocation | null {
  const last = points.length - 1;
  if (last < 0) return null;
  const start = Math.min(Math.max(0, fromIndex), last);
  if (start === last) {
    const point = points[last] as GeoPoint;
    return {
      segmentIndex: last,
      t: 0,
      index: last,
      point,
      distanceMeters: haversineMeters(p, point),
    };
  }
  let best: PolylineLocation | null = null;
  const end = Math.min(last, start + Math.max(1, maxSegments));
  for (let i = start; i < end; i += 1) {
    const projection = projectOnSegment(p, points[i] as GeoPoint, points[i + 1] as GeoPoint);
    if (best === null || projection.distanceMeters < best.distanceMeters) {
      best = { ...projection, segmentIndex: i, index: i + projection.t };
    }
  }
  return best;
}

export interface ReachedIndexOptions {
  /** Index déjà atteint : le résultat ne descend jamais en dessous. */
  readonly fromIndex?: number;
  /** Distance à laquelle une station est considérée comme atteinte. */
  readonly arrivalRadiusMeters?: Meters;
  /** Fenêtre de recherche, en segments après `fromIndex`. */
  readonly maxSegments?: number;
}

/** Rayon par défaut autour d'une station pour la considérer comme atteinte. */
export const DEFAULT_ARRIVAL_RADIUS_METERS: Meters = 200;

/**
 * Index de la dernière station atteinte ou dépassée le long de la polyligne :
 * la station au début du segment courant, ou la suivante si on est dans son rayon d'arrivée.
 */
export function reachedIndexOnPolyline(
  points: readonly GeoPoint[],
  p: GeoPoint,
  options: ReachedIndexOptions = {},
): number {
  const fromIndex = options.fromIndex ?? 0;
  const radius = options.arrivalRadiusMeters ?? DEFAULT_ARRIVAL_RADIUS_METERS;
  const located = locateOnPolyline(points, p, fromIndex, options.maxSegments);
  if (located === null) return fromIndex;
  const next = points[located.segmentIndex + 1];
  const reached =
    located.t === 1 || (next !== undefined && haversineMeters(p, next) <= radius)
      ? located.segmentIndex + 1
      : located.segmentIndex;
  return Math.max(fromIndex, Math.min(reached, points.length - 1));
}

/** Longueur du tracé entre deux positions fractionnaires (0 si `to` ≤ `from`). */
export function distanceAlongPolyline(
  points: readonly GeoPoint[],
  from: number,
  to: number,
): Meters {
  const last = points.length - 1;
  if (last < 1) return 0;
  const a = Math.min(Math.max(0, from), last);
  const b = Math.min(Math.max(0, to), last);
  let total = 0;
  for (let i = Math.floor(a); i < Math.ceil(b); i += 1) {
    const segment = haversineMeters(points[i] as GeoPoint, points[i + 1] as GeoPoint);
    const covered = Math.min(b, i + 1) - Math.max(a, i);
    total += segment * Math.max(0, covered);
  }
  return total;
}
