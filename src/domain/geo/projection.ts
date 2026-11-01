import { haversineMeters, toLocalMeters } from './distance';
import type { GeoPoint, Meters } from './types';

export interface SegmentProjection {
  /** Point du segment le plus proche. */
  readonly point: GeoPoint;
  /** Position sur le segment : 0 = début, 1 = fin. */
  readonly t: number;
  /** Distance entre le point projeté et le point d'origine. */
  readonly distanceMeters: Meters;
}

/** Projection orthogonale de `p` sur le segment [a, b], bornée aux extrémités. */
export function projectOnSegment(p: GeoPoint, a: GeoPoint, b: GeoPoint): SegmentProjection {
  const referenceLat = (a.lat + b.lat) / 2;
  const ab = toLocalMeters(a, b, referenceLat);
  const ap = toLocalMeters(a, p, referenceLat);
  const lengthSquared = ab.x * ab.x + ab.y * ab.y;
  const raw = lengthSquared === 0 ? 0 : (ap.x * ab.x + ap.y * ab.y) / lengthSquared;
  const t = Math.min(1, Math.max(0, raw));
  const point =
    t === 0 ? a : { lat: a.lat + t * (b.lat - a.lat), lon: a.lon + t * (b.lon - a.lon) };
  return { point, t, distanceMeters: haversineMeters(p, point) };
}
