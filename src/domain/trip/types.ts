import type { AlarmProgram } from '../alarm/types';
import type { TripPlan } from '../planning/types';
import type { EpochMs } from '../shared/time';
import type { LocationFix } from '../trigger/types';

export type AlarmTrigger =
  /** Position dans la zone de l'arrêt de réveil. */
  | 'zone'
  /** La progression sur le tracé a dépassé l'arrêt de réveil (trou de positions). */
  | 'progress'
  /** Filet temporel côté JS. */
  | 'safetyNet'
  /** Géorepérage natif (app relancée par l'OS ou JS en retard). */
  | 'nativeGeofence'
  /** Alarme système programmée (AlarmKit / AlarmManager). */
  | 'nativeSafetyNet';

export interface TripProgress {
  /** Index dans plan.stops de la dernière station atteinte ou dépassée (0 = origine). */
  readonly reachedIndex: number;
  readonly lastFix: LocationFix | null;
}

export type TripState =
  | { readonly phase: 'idle' }
  | {
      readonly phase: 'riding';
      readonly plan: TripPlan;
      readonly program: AlarmProgram;
      readonly progress: TripProgress;
      readonly startedAt: EpochMs;
      /** Échéance courante du filet (recalculée quand la progression avance). */
      readonly safetyNetAt: EpochMs;
    }
  | {
      readonly phase: 'alarming';
      readonly plan: TripPlan;
      readonly program: AlarmProgram;
      readonly progress: TripProgress;
      readonly startedAt: EpochMs;
      readonly alarmStartedAt: EpochMs;
      readonly trigger: AlarmTrigger;
      /** Les écouteurs ont disparu pendant l'alarme : vibration seule. */
      readonly headphonesLost: boolean;
    }
  | {
      readonly phase: 'awake';
      readonly plan: TripPlan;
      readonly trigger: AlarmTrigger;
      readonly acknowledgedAt: EpochMs;
    }
  | { readonly phase: 'cancelled'; readonly plan: TripPlan; readonly cancelledAt: EpochMs };

export type TripEvent =
  | {
      readonly type: 'START';
      readonly plan: TripPlan;
      readonly program: AlarmProgram;
      readonly now: EpochMs;
    }
  /** Trajet retrouvé côté natif au redémarrage de l'app. */
  | {
      readonly type: 'RESTORE';
      readonly plan: TripPlan;
      readonly program: AlarmProgram;
      readonly alarming: boolean;
      readonly now: EpochMs;
    }
  | { readonly type: 'LOCATION'; readonly fix: LocationFix }
  | { readonly type: 'TICK'; readonly now: EpochMs }
  | {
      readonly type: 'NATIVE_ALARM';
      readonly source: 'geofence' | 'safetyNet';
      readonly now: EpochMs;
    }
  | { readonly type: 'HEADPHONES_LOST'; readonly now: EpochMs }
  | { readonly type: 'ACKNOWLEDGE'; readonly now: EpochMs }
  | { readonly type: 'CANCEL'; readonly now: EpochMs }
  /** Retour à l'accueil après 'awake' ou 'cancelled'. */
  | { readonly type: 'RESET' };

/** Ce qu'affichent la Live Activity (iOS) et la notification persistante (Android). */
export interface TripStatus {
  readonly lineShortName: string;
  readonly lineColor: string;
  readonly lineTextColor: string;
  readonly wakeStationName: string;
  readonly destinationName: string;
  /** Arrêts restants avant l'arrêt de réveil (0 quand on y est). */
  readonly stopsBeforeWake: number;
  readonly phase: 'riding' | 'alarming';
}

export type TripCommand =
  /** Démarre la localisation continue, le géorepérage natif et la persistance du trajet. */
  | { readonly type: 'START_TRACKING'; readonly plan: TripPlan; readonly program: AlarmProgram }
  | { readonly type: 'STOP_TRACKING' }
  | { readonly type: 'PLAY_ALARM'; readonly program: AlarmProgram }
  | { readonly type: 'STOP_ALARM' }
  | {
      readonly type: 'SCHEDULE_SAFETY_NET';
      readonly at: EpochMs;
      readonly title: string;
      readonly body: string;
    }
  | { readonly type: 'CANCEL_SAFETY_NET' }
  | { readonly type: 'SHOW_STATUS'; readonly status: TripStatus }
  | { readonly type: 'UPDATE_STATUS'; readonly status: TripStatus }
  | { readonly type: 'END_STATUS' };

export interface Transition {
  readonly state: TripState;
  readonly commands: readonly TripCommand[];
}
