import type { GeoPoint, Meters } from './types';

/** Rayon terrestre moyen (IUGG), en mètres. */
export const EARTH_RADIUS_METERS = 6_371_008.8;

const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;
const toDegrees = (radians: number): number => (radians * 180) / Math.PI;

/** Distance orthodromique entre deux points (formule de haversine). */
export function haversineMeters(a: GeoPoint, b: GeoPoint): Meters {
  const dLat = toRadians(b.lat - a.lat);
  const dLon = toRadians(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Point décalé de `eastMeters` vers l'est et `northMeters` vers le nord.
 * Approximation locale, exacte à quelques centimètres sur l'échelle d'une ligne de transport.
 */
export function offsetPoint(origin: GeoPoint, eastMeters: Meters, northMeters: Meters): GeoPoint {
  return {
    lat: origin.lat + toDegrees(northMeters / EARTH_RADIUS_METERS),
    lon:
      origin.lon + toDegrees(eastMeters / (EARTH_RADIUS_METERS * Math.cos(toRadians(origin.lat)))),
  };
}

/** Coordonnées planes locales (mètres) de `p` autour de `origin`, projection équirectangulaire. */
export function toLocalMeters(
  origin: GeoPoint,
  p: GeoPoint,
  referenceLat: number = origin.lat,
): { readonly x: Meters; readonly y: Meters } {
  return {
    x: toRadians(p.lon - origin.lon) * Math.cos(toRadians(referenceLat)) * EARTH_RADIUS_METERS,
    y: toRadians(p.lat - origin.lat) * EARTH_RADIUS_METERS,
  };
}
