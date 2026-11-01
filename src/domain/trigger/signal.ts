import type { Meters } from '../geo/types';
import type { DurationMs, EpochMs } from '../shared/time';
import { IMPRECISE_FIX_ACCURACY_METERS } from './evaluateFix';
import type { LocationFix } from './types';

/**
 * Qualité du signal de localisation, pour l'UI.
 * - 'precise' : précision de type GPS ;
 * - 'approximate' : utilisable pour déclencher (réseau, Wi-Fi) ;
 * - 'weak' : au-delà du seuil de `evaluateFix`, ne déclenche jamais seule ;
 * - 'stale' : dernière position trop ancienne ; 'none' : aucune position.
 */
export type SignalQuality = 'none' | 'precise' | 'approximate' | 'weak' | 'stale';

/** Jusqu'à cette incertitude, la position est dite précise. */
export const PRECISE_SIGNAL_ACCURACY_METERS: Meters = 100;

/** Au-delà de cet âge, la dernière position est périmée. */
export const SIGNAL_STALE_AFTER_MS: DurationMs = 60_000;

export function signalOf(lastFix: LocationFix | null, now: EpochMs): SignalQuality {
  if (lastFix === null) return 'none';
  if (now - lastFix.timestamp > SIGNAL_STALE_AFTER_MS) return 'stale';
  const accuracy = lastFix.accuracyMeters;
  if (!Number.isFinite(accuracy) || accuracy > IMPRECISE_FIX_ACCURACY_METERS) return 'weak';
  return accuracy > PRECISE_SIGNAL_ACCURACY_METERS ? 'approximate' : 'precise';
}
