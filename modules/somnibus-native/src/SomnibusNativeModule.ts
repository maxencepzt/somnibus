import { NativeModule, requireNativeModule } from 'expo';

import type {
  NativeActiveTrip,
  NativeAlarmProgram,
  NativeAudioRoute,
  NativeBenchTest,
  NativeDeviceInfo,
  NativePermissionKind,
  NativePermissionStatus,
  NativeSoundSpec,
  NativeTripSession,
  NativeTripStatus,
  NativeVibrationDriver,
  NativeVibrationSpec,
  SomnibusNativeModuleEvents,
} from './SomnibusNative.types';

/**
 * API exposée par Swift (`ios/SomnibusNativeModule.swift`) et Kotlin
 * (`android/.../SomnibusNativeModule.kt`). Les deux implémentations doivent coller à ces signatures.
 */
declare class SomnibusNativeModule extends NativeModule<SomnibusNativeModuleEvents> {
  // Trajet ------------------------------------------------------------------
  /** Démarre localisation continue, géorepérage, persistance ; Android : service au premier plan. */
  startTrip(session: NativeTripSession): Promise<void>;
  /**
   * Arrête tout ce que startTrip a démarré, annule aussi le filet de sécurité et efface la
   * persistance : un trajet arrêté ne laisse aucune alarme armée. Idempotent.
   * startTrip rappelé pour la même sessionId (reprise après redémarrage) ne remet rien à zéro.
   */
  stopTrip(): Promise<void>;
  getActiveTrip(): Promise<NativeActiveTrip | null>;
  /** Android : notification persistante. iOS : Live Activity (no-op tant qu'elle n'existe pas). */
  updateTripStatus(status: NativeTripStatus): Promise<void>;
  endTripStatus(): Promise<void>;

  // Alarme ------------------------------------------------------------------
  /** Joue le programme ; remplace une alarme en cours. Android : notification plein écran. */
  playAlarm(program: NativeAlarmProgram): Promise<void>;
  /** Idempotent. */
  stopAlarm(): Promise<void>;
  preview(
    vibration: NativeVibrationSpec | null,
    sound: NativeSoundSpec | null,
    durationMs: number,
  ): Promise<void>;
  stopPreview(): Promise<void>;

  // Filet de sécurité -------------------------------------------------------
  /** iOS : AlarmKit. Android : AlarmManager.setAlarmClock. Remplace un filet existant. */
  scheduleSafetyNet(atMs: number, title: string, body: string): Promise<void>;
  /** Idempotent. */
  cancelSafetyNet(): Promise<void>;

  // Audio -------------------------------------------------------------------
  getAudioRoute(): Promise<NativeAudioRoute>;
  getMediaVolume(): Promise<number>;

  // Permissions et appareil -------------------------------------------------
  getPermissionStatus(kind: NativePermissionKind): Promise<NativePermissionStatus>;
  requestPermission(kind: NativePermissionKind): Promise<NativePermissionStatus>;
  openPermissionSettings(kind: NativePermissionKind): Promise<void>;
  getDeviceInfo(): Promise<NativeDeviceInfo>;

  // Banc d'essai ------------------------------------------------------------
  getAvailableVibrationDrivers(): Promise<NativeVibrationDriver[]>;
  /** Pilotes à essayer dans l'ordre pendant un vrai trajet (persisté). ['auto'] par défaut. */
  setPreferredVibrationDrivers(drivers: NativeVibrationDriver[]): Promise<void>;
  runBenchTest(test: NativeBenchTest): Promise<void>;
  stopBenchTest(): Promise<void>;
}

export default requireNativeModule<SomnibusNativeModule>('SomnibusNative');
