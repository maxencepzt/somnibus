/**
 * Ports : interfaces que la couche application consomme et que les adaptateurs implémentent.
 * Contrat figé (voir CLAUDE.md).
 */
import type {
  AlarmProgram,
  AlarmSettings,
  AudioRoute,
  SoundId,
  SoundRoute,
  VibrationPattern,
} from '../alarm/types';
import type { Favorite } from '../favorites/types';
import type { JournalEntry, JournalTrip } from '../journal/types';
import type { TransitNetwork } from '../network/types';
import type { TripPlan } from '../planning/types';
import type { DurationMs, EpochMs } from '../shared/time';
import type { LocationFix } from '../trigger/types';
import type { TripStatus } from '../trip/types';

export type Unsubscribe = () => void;

export interface Clock {
  now(): EpochMs;
}

export interface TrackingSession {
  /** Identifiant unique du trajet, généré par la couche application. */
  readonly sessionId: string;
  readonly plan: TripPlan;
  readonly program: AlarmProgram;
  readonly status: TripStatus;
}

export interface RestoredTrip {
  readonly sessionId: string;
  readonly plan: TripPlan;
  readonly program: AlarmProgram;
  /** Le natif a déjà déclenché l'alarme (géorepérage ou filet) pendant que JS était absent. */
  readonly alarming: boolean;
}

export type NativeAlarmSource = 'geofence' | 'safetyNet';

export interface TrackingError {
  readonly code:
    'permissionRevoked' | 'locationUnavailable' | 'serviceStopped' | 'geofenceUnavailable';
  readonly message: string;
}

/** Localisation continue + géorepérage natif + persistance du trajet. */
export interface TripTracker {
  start(session: TrackingSession): Promise<void>;
  stop(): Promise<void>;
  /** Trajet actif retrouvé côté natif (après un redémarrage de l'app), ou null. */
  restore(): Promise<RestoredTrip | null>;
  onFix(listener: (fix: LocationFix) => void): Unsubscribe;
  onNativeAlarm(
    listener: (event: { readonly source: NativeAlarmSource; readonly at: EpochMs }) => void,
  ): Unsubscribe;
  onError(listener: (error: TrackingError) => void): Unsubscribe;
}

export type AlarmPlayerEvent =
  | { readonly type: 'started'; readonly at: EpochMs }
  | { readonly type: 'stepReached'; readonly stepIndex: number; readonly at: EpochMs }
  | { readonly type: 'headphonesLost'; readonly at: EpochMs }
  | { readonly type: 'stopped'; readonly at: EpochMs };

export interface PreviewRequest {
  readonly vibration?: { readonly pattern: VibrationPattern; readonly intensity: number };
  readonly sound?: {
    readonly soundId: SoundId;
    readonly volume: number;
    readonly route: SoundRoute;
  };
  readonly durationMs: DurationMs;
}

export interface AlarmPlayer {
  play(program: AlarmProgram): Promise<void>;
  stop(): Promise<void>;
  /** Aperçu court dans les réglages (premier plan). */
  preview(request: PreviewRequest): Promise<void>;
  stopPreview(): Promise<void>;
  onEvent(listener: (event: AlarmPlayerEvent) => void): Unsubscribe;
}

export interface AudioRouteMonitor {
  current(): Promise<AudioRoute>;
  /** Volume média du système, 0..1, pour avertir avant le départ. */
  mediaVolume(): Promise<number>;
  onChange(listener: (route: AudioRoute) => void): Unsubscribe;
}

export interface SafetyNetScheduler {
  schedule(at: EpochMs, title: string, body: string): Promise<void>;
  cancel(): Promise<void>;
}

/** Live Activity (iOS) / notification persistante (Android). */
export interface TripStatusPresenter {
  show(status: TripStatus): Promise<void>;
  update(status: TripStatus): Promise<void>;
  end(): Promise<void>;
}

export type PermissionKind =
  | 'locationForeground'
  | 'locationAlways'
  | 'notifications'
  | 'alarms'
  | 'fullScreenIntent'
  | 'exactAlarm'
  | 'batteryOptimization';

export type PermissionStatus = 'granted' | 'denied' | 'notDetermined' | 'notApplicable';

export interface PermissionsGateway {
  status(kind: PermissionKind): Promise<PermissionStatus>;
  request(kind: PermissionKind): Promise<PermissionStatus>;
  openSettings(kind: PermissionKind): Promise<void>;
}

export interface DeviceInfo {
  readonly platform: 'ios' | 'android';
  readonly osVersion: string;
  /** "samsung", "oneplus", "apple"… en minuscules. */
  readonly manufacturer: string;
}

export interface DeviceInfoProvider {
  get(): Promise<DeviceInfo>;
}

export interface KeyValueStore {
  get<T>(key: string): T | null;
  set<T>(key: string, value: T): void;
  remove(key: string): void;
}

export interface FavoritesRepository {
  list(): readonly Favorite[];
  save(favorite: Favorite): void;
  remove(id: string): void;
  /** Réordonne selon la liste d'identifiants fournie. */
  reorder(ids: readonly string[]): void;
}

export interface SettingsRepository {
  loadAlarmSettings(): AlarmSettings;
  saveAlarmSettings(settings: AlarmSettings): void;
}

export interface NetworkRepository {
  load(): Promise<TransitNetwork>;
}

export interface TripJournalRepository {
  startTrip(id: string, at: EpochMs): void;
  append(tripId: string, entry: JournalEntry): void;
  list(): readonly JournalTrip[];
  /** JSON prêt à partager. */
  export(tripId: string): string;
  clear(): void;
}
