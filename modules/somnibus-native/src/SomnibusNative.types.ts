/**
 * Contrat entre JS et le natif (Swift / Kotlin). FIGÉ : toute modification passe par l'agent principal.
 *
 * Conventions :
 * - instants en epoch ms (number), durées en ms, distances en mètres, volumes et amplitudes en 0..1 ;
 * - objets plats sérialisables (Records Expo côté natif) ;
 * - les chaînes littérales sont des Enumerable côté natif.
 */

// ---------------------------------------------------------------------------
// Alarme
// ---------------------------------------------------------------------------

export type NativeVibrationSegment = {
  durationMs: number;
  /** 0 = pause, 1 = intensité maximale. */
  amplitude: number;
};

export type NativeVibrationSpec = {
  segments: NativeVibrationSegment[];
  /** Rejouer le motif en boucle jusqu'à l'étape suivante ou l'arrêt. */
  repeat: boolean;
  /** Multiplicateur appliqué aux amplitudes, 0..1. */
  intensity: number;
};

/** 'headphones' : jamais de haut-parleur (usage média). 'any' : sortie alarme du système. */
export type NativeSoundRoute = 'headphones' | 'any';

export type NativeSoundSpec = {
  /** Nom du fichier embarqué sans extension : 'gentleChime' | 'classicAlarm' | 'risingTone' | 'silence'. */
  soundId: string;
  volume: number;
  route: NativeSoundRoute;
};

export type NativeAlarmStep = {
  afterMs: number;
  sound: NativeSoundSpec | null;
  vibration: NativeVibrationSpec | null;
};

export type NativeAlarmProgram = {
  /** Triées par afterMs croissant, la première à 0. Chaque étape remplace la précédente. */
  steps: NativeAlarmStep[];
  /**
   * À appliquer immédiatement, sans attendre JS, si une route 'headphones' perd ses écouteurs :
   * couper le son, jouer cette vibration. Les étapes suivantes gardent leur vibration mais
   * aucun son 'headphones' ne doit plus jamais sortir du haut-parleur.
   */
  onHeadphonesLost: NativeVibrationSpec;
  /** "Descends à La Défense" (notification plein écran, alerte). */
  title: string;
  /** "Dans 1 arrêt". */
  body: string;
};

export type NativeAlarmEvent =
  | { type: 'started'; at: number }
  | { type: 'stepReached'; stepIndex: number; at: number }
  | { type: 'headphonesLost'; at: number }
  /** L'utilisateur a arrêté l'alarme depuis une UI système (notification, AlarmActivity, AlarmKit) ou JS a appelé stopAlarm. */
  | { type: 'stopped'; at: number };

// ---------------------------------------------------------------------------
// Trajet
// ---------------------------------------------------------------------------

export type NativeTripStatus = {
  lineShortName: string;
  lineColor: string;
  lineTextColor: string;
  wakeStationName: string;
  destinationName: string;
  stopsBeforeWake: number;
  phase: 'riding' | 'alarming';
};

export type NativeGeofence = {
  latitude: number;
  longitude: number;
  radiusMeters: number;
};

export type NativeTripSession = {
  /** Identifiant unique du trajet (généré côté JS). */
  sessionId: string;
  /** Zone surveillée par le géorepérage natif (filet n° 2). */
  geofence: NativeGeofence;
  /** Programme joué par le natif si le géorepérage se déclenche sans JS. */
  program: NativeAlarmProgram;
  /** Contenu initial de la notification persistante / Live Activity. */
  status: NativeTripStatus;
  /** JSON opaque (plan + programme) rendu tel quel par getActiveTrip. */
  payload: string;
};

export type NativeActiveTrip = {
  sessionId: string;
  payload: string;
  /**
   * Une alarme a sonné pour ce trajet (géorepérage, filet, ou programme lancé par JS via
   * playAlarm) et n'a pas été acquittée. Conservé si startTrip est rappelé pour la même session.
   */
  alarming: boolean;
};

export type NativeLocationFix = {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  timestamp: number;
  source: 'gps' | 'network' | 'unknown';
};

/**
 * Le natif a déclenché l'alarme sans JS. Géorepérage : si le module JS est attaché, le natif
 * attend 8 s (le domaine décide d'abord) ; sinon il joue le programme immédiatement.
 */
export type NativeAlarmTriggerEvent = {
  source: 'geofence' | 'safetyNet';
  at: number;
};

export type NativeTrackingError = {
  code: 'permissionRevoked' | 'locationUnavailable' | 'serviceStopped' | 'geofenceUnavailable';
  message: string;
};

// ---------------------------------------------------------------------------
// Audio, permissions, appareil
// ---------------------------------------------------------------------------

export type NativeAudioRoute = {
  headphones: boolean;
  kind: 'wired' | 'bluetooth' | 'none';
};

export type NativePermissionKind =
  | 'locationForeground'
  | 'locationAlways'
  | 'notifications'
  | 'alarms'
  | 'fullScreenIntent'
  | 'exactAlarm'
  | 'batteryOptimization';

export type NativePermissionStatus = 'granted' | 'denied' | 'notDetermined' | 'notApplicable';

export type NativeDeviceInfo = {
  platform: 'ios' | 'android';
  osVersion: string;
  /** En minuscules : 'apple', 'samsung', 'oneplus'… */
  manufacturer: string;
  model: string;
};

// ---------------------------------------------------------------------------
// Banc d'essai
// ---------------------------------------------------------------------------

/**
 * Pilotes de vibration. 'auto' laisse le natif choisir selon l'état de l'app.
 * iOS : coreHaptics (premier plan), systemSound (kSystemSoundID_Vibrate enchaînés),
 * notification (notifications locales rapprochées), alarmKit (alarme système quasi muette).
 * Android : androidVibrator.
 */
export type NativeVibrationDriver =
  'auto' | 'coreHaptics' | 'systemSound' | 'notification' | 'alarmKit' | 'androidVibrator';

export type NativeBenchTest = {
  /** Délai avant de jouer, le temps de verrouiller l'écran. Le natif garde l'app active pendant ce délai. */
  delayMs: number;
  /** Durée maximale avant arrêt automatique. */
  durationMs: number;
  /** Pilote forcé pour la vibration, ou 'auto'. */
  driver: NativeVibrationDriver;
  program: NativeAlarmProgram;
};

// ---------------------------------------------------------------------------
// Événements
// ---------------------------------------------------------------------------

export type SomnibusNativeModuleEvents = {
  onLocation: (fix: NativeLocationFix) => void;
  onNativeAlarm: (event: NativeAlarmTriggerEvent) => void;
  onAlarmEvent: (event: NativeAlarmEvent) => void;
  onAudioRouteChange: (route: NativeAudioRoute) => void;
  onTrackingError: (error: NativeTrackingError) => void;
};
