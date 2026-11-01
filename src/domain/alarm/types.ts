import type { DurationMs } from '../shared/time';

export type AlarmOutput = 'vibration' | 'sound' | 'soundAndVibration';

export type VibrationPatternId = 'shortPulses' | 'longPulses' | 'crescendo' | 'heartbeat';

/** Nom de fichier son embarqué côté natif (sans extension), cf. assets/sounds/. */
export type SoundId = 'gentleChime' | 'classicAlarm' | 'risingTone';

export interface AlarmSettings {
  readonly output: AlarmOutput;
  /** Le son ne sort que dans des écouteurs ; sans écouteurs, vibration seule. */
  readonly headphonesOnly: boolean;
  readonly vibrationPatternId: VibrationPatternId;
  readonly soundId: SoundId;
  /** Délai sans réaction avant intensification. */
  readonly escalationDelaySeconds: number;
}

export interface VibrationSegment {
  readonly durationMs: DurationMs;
  /** 0 = arrêt, 1 = intensité maximale. */
  readonly amplitude: number;
}

export interface VibrationPattern {
  readonly id: VibrationPatternId;
  readonly segments: readonly VibrationSegment[];
  /** Rejouer le motif en boucle jusqu'à la prochaine étape ou l'arrêt. */
  readonly repeat: boolean;
}

/** 'headphones' : jamais de haut-parleur. 'any' : sortie alarme du système (haut-parleur, et écouteurs si branchés). */
export type SoundRoute = 'headphones' | 'any';

export interface SoundSpec {
  readonly soundId: SoundId;
  /** Volume du lecteur, 0..1, relatif au volume système. */
  readonly volume: number;
  readonly route: SoundRoute;
}

export interface VibrationSpec {
  readonly pattern: VibrationPattern;
  /** Multiplicateur d'amplitude, 0..1. */
  readonly intensity: number;
}

export interface AlarmStep {
  /** Délai depuis le début de l'alarme. La première étape est à 0. */
  readonly afterMs: DurationMs;
  readonly sound: SoundSpec | null;
  readonly vibration: VibrationSpec | null;
}

/**
 * Programme d'alarme déclaratif, calculé par le domaine et joué tel quel par le natif.
 * Le natif applique `onHeadphonesLost` sans repasser par JS.
 */
export interface AlarmProgram {
  /** Triées par afterMs croissant. */
  readonly steps: readonly AlarmStep[];
  /** Vibration à jouer (à la place de tout son 'headphones') si les écouteurs disparaissent. */
  readonly onHeadphonesLost: VibrationSpec;
  /** "Descends à La Défense". */
  readonly title: string;
  /** "Dans 1 arrêt". */
  readonly body: string;
}

export type AudioRouteKind = 'wired' | 'bluetooth' | 'none';

export interface AudioRoute {
  readonly headphones: boolean;
  readonly kind: AudioRouteKind;
}
