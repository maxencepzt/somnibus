import type { TripPlan } from '../planning/types';
import { ESCALATION_PATTERN_ID, VIBRATION_PATTERNS } from './patterns';
import type {
  AlarmProgram,
  AlarmSettings,
  AlarmStep,
  AudioRoute,
  SoundSpec,
  VibrationSpec,
} from './types';

export const DEFAULT_ESCALATION_DELAY_SECONDS = 30;
export const MIN_ESCALATION_DELAY_SECONDS = 5;
export const MAX_ESCALATION_DELAY_SECONDS = 300;

export const DEFAULT_ALARM_SETTINGS: AlarmSettings = {
  output: 'soundAndVibration',
  headphonesOnly: true,
  vibrationPatternId: 'crescendo',
  soundId: 'gentleChime',
  escalationDelaySeconds: DEFAULT_ESCALATION_DELAY_SECONDS,
};

/** Volume du lecteur à chaque étape : doux, plus fort, maximal. */
export const SOUND_VOLUME_STEPS = [0.5, 0.8, 1] as const;
/** Intensité de vibration à chaque étape. */
export const VIBRATION_INTENSITY_STEPS = [0.6, 1, 1] as const;

export interface AlarmContext {
  readonly destinationName: string;
  /** Arrêts entre l'arrêt de réveil et la destination. */
  readonly stopsToDestination: number;
}

export function alarmContextOf(plan: TripPlan): AlarmContext {
  const last = plan.stops.length - 1;
  return {
    destinationName: plan.stops[last]?.name ?? '',
    stopsToDestination: last - plan.wakeIndex,
  };
}

export function alarmTexts(context: AlarmContext): { title: string; body: string } {
  const stops = Math.max(1, context.stopsToDestination);
  return {
    title: `Descends à ${context.destinationName}`,
    body: stops === 1 ? 'Dans 1 arrêt' : `Dans ${stops} arrêts`,
  };
}

const escalationDelayMs = (seconds: number): number => {
  const safe = Number.isFinite(seconds) ? seconds : DEFAULT_ESCALATION_DELAY_SECONDS;
  return (
    Math.min(MAX_ESCALATION_DELAY_SECONDS, Math.max(MIN_ESCALATION_DELAY_SECONDS, safe)) * 1_000
  );
};

/**
 * Programme d'alarme joué tel quel par le natif.
 *
 * - étape 0 : réglage choisi, son doux (plus vibration si le son passe par les écouteurs) ;
 * - étape 1 (après le délai d'escalade) : son plus fort et vibration à pleine intensité ;
 * - étape 2 (deux délais) : son maximal et motif le plus insistant.
 *
 * Écouteurs exigés mais absents : aucun son, vibration seule (jamais de haut-parleur).
 */
export function buildAlarmProgram(
  settings: AlarmSettings,
  route: AudioRoute,
  context: AlarmContext,
): AlarmProgram {
  const soundPlays =
    settings.output !== 'vibration' && (!settings.headphonesOnly || route.headphones);
  // Un son réservé aux écouteurs peut ne pas être entendu (écouteur retiré, volume bas) :
  // on vibre dès la première étape.
  const vibratesFromStart = settings.output !== 'sound' || !soundPlays || settings.headphonesOnly;
  const chosen = VIBRATION_PATTERNS[settings.vibrationPatternId];
  const delay = escalationDelayMs(settings.escalationDelaySeconds);

  const sound = (step: 0 | 1 | 2): SoundSpec | null =>
    soundPlays
      ? {
          soundId: settings.soundId,
          volume: SOUND_VOLUME_STEPS[step],
          route: settings.headphonesOnly ? 'headphones' : 'any',
        }
      : null;
  const vibration = (step: 0 | 1 | 2): VibrationSpec | null => {
    if (step === 0 && !vibratesFromStart) return null;
    const pattern = step === 2 ? VIBRATION_PATTERNS[ESCALATION_PATTERN_ID] : chosen;
    return { pattern, intensity: VIBRATION_INTENSITY_STEPS[step] };
  };

  const steps: AlarmStep[] = ([0, 1, 2] as const).map((step) => ({
    afterMs: step * delay,
    sound: sound(step),
    vibration: vibration(step),
  }));

  return {
    steps,
    onHeadphonesLost: { pattern: chosen, intensity: 1 },
    ...alarmTexts(context),
  };
}

/** Programme d'alarme d'un trajet planifié. */
export function buildAlarmProgramForPlan(
  settings: AlarmSettings,
  route: AudioRoute,
  plan: TripPlan,
): AlarmProgram {
  return buildAlarmProgram(settings, route, alarmContextOf(plan));
}
