import type { DurationMs } from '../shared/time';
import type { VibrationPattern, VibrationPatternId, VibrationSegment } from './types';

const on = (durationMs: DurationMs, amplitude = 1): VibrationSegment => ({ durationMs, amplitude });
const off = (durationMs: DurationMs): VibrationSegment => ({ durationMs, amplitude: 0 });

/**
 * Catalogue des motifs de vibration. Durées choisies pour rester perceptibles en poche :
 * aucune impulsion sous 100 ms, cycles de 1 à 3 s.
 */
export const VIBRATION_PATTERNS: Readonly<Record<VibrationPatternId, VibrationPattern>> = {
  shortPulses: {
    id: 'shortPulses',
    segments: [on(150), off(150), on(150), off(150), on(150), off(700)],
    repeat: true,
  },
  longPulses: {
    id: 'longPulses',
    segments: [on(900), off(400), on(900), off(600)],
    repeat: true,
  },
  crescendo: {
    id: 'crescendo',
    segments: [
      on(300, 0.25),
      off(200),
      on(300, 0.5),
      off(200),
      on(400, 0.75),
      off(200),
      on(700, 1),
      off(700),
    ],
    repeat: true,
  },
  heartbeat: {
    id: 'heartbeat',
    segments: [on(120), off(100), on(180, 0.7), off(900)],
    repeat: true,
  },
};

/** Motif le plus insistant (plus forte part de vibration), utilisé pour la dernière escalade. */
export const ESCALATION_PATTERN_ID: VibrationPatternId = 'longPulses';

export function cycleDurationMs(pattern: VibrationPattern): DurationMs {
  return pattern.segments.reduce((total, s) => total + s.durationMs, 0);
}
