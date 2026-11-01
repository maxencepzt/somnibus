import type { Meters } from '../geo/types';
import type { TransitMode } from '../network/types';

/** Rayon de zone de réveil par mode, pour une interstation « normale ». */
export const ZONE_BASE_RADIUS_METERS: Readonly<Record<TransitMode, Meters>> = {
  metro: 400,
  tram: 350,
  bus: 300,
  rer: 800,
  train: 800,
};

export const ZONE_MIN_RADIUS_METERS: Meters = 200;
export const ZONE_MAX_RADIUS_METERS: Meters = 1_500;

/** Au plus 80 % de l'interstation : la zone ne doit pas englober la station précédente. */
export const ZONE_MAX_SHARE_OF_INTERSTATION = 0.8;
/** Au moins 30 % de l'interstation : sur les longues interstations, le train va vite. */
export const ZONE_MIN_SHARE_OF_INTERSTATION = 0.3;

/**
 * Rayon de la zone autour de l'arrêt de réveil, selon le mode et la distance
 * entre l'arrêt de réveil et la station qui le précède.
 */
export function zoneRadiusMeters(mode: TransitMode, previousInterstationMeters: Meters): Meters {
  const base = ZONE_BASE_RADIUS_METERS[mode];
  const d = previousInterstationMeters;
  const raw =
    Number.isFinite(d) && d > 0
      ? Math.max(
          Math.min(base, ZONE_MAX_SHARE_OF_INTERSTATION * d),
          ZONE_MIN_SHARE_OF_INTERSTATION * d,
        )
      : base;
  return Math.round(Math.min(ZONE_MAX_RADIUS_METERS, Math.max(ZONE_MIN_RADIUS_METERS, raw)));
}
