const GTFS_TIME = /^(\d{1,3}):([0-5]\d):([0-5]\d)$/;

/**
 * Convertit une heure GTFS ("H:MM:SS" ou "HH:MM:SS") en secondes depuis le début du jour de service.
 * Les heures au-delà de 24 (voyages après minuit, ex. "25:10:00") sont valides en GTFS.
 */
export function parseGtfsTime(text: string | undefined): number | null {
  const match = GTFS_TIME.exec((text ?? '').trim());
  if (!match) return null;
  const [, h, m, s] = match;
  return Number(h) * 3600 + Number(m) * 60 + Number(s);
}
