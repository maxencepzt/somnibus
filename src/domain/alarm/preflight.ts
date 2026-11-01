/**
 * Contrôles avant départ : ce que la feuille « Contrôle avant départ » affiche.
 * 'blocking' : impossible de partir (pas de bouton « Partir quand même »).
 * 'warning' : demander confirmation. 'info' : à signaler sans interrompre le départ.
 */
import type { PermissionKind, PermissionStatus } from '../ports';
import type { AlarmSettings, AudioRoute } from './types';

export type PreflightSeverity = 'blocking' | 'warning' | 'info';

export type PreflightWarning =
  /** Mode écouteurs seulement sans écouteurs : l'alarme ne fera que vibrer. */
  | { readonly code: 'NO_HEADPHONES'; readonly severity: 'warning'; readonly fallback: 'vibration' }
  /** Volume média trop bas pour entendre le son dans les écouteurs (le son « alarme » ne dépend pas du volume média). */
  | { readonly code: 'LOW_MEDIA_VOLUME'; readonly severity: 'warning'; readonly volume: number }
  /** Localisation refusée : aucun déclenchement par position possible. */
  | { readonly code: 'LOCATION_DENIED'; readonly severity: 'blocking' }
  /** Localisation jamais demandée : la demander avant de partir. */
  | { readonly code: 'LOCATION_NOT_REQUESTED'; readonly severity: 'blocking' }
  /** Notifications refusées : pas d'alarme visible écran verrouillé, pas de statut. */
  | { readonly code: 'NOTIFICATIONS_DENIED'; readonly severity: 'warning' }
  /** Alarme système (AlarmKit / alarme exacte) refusée : pas de filet de secours. */
  | {
      readonly code: 'SAFETY_NET_UNAVAILABLE';
      readonly severity: 'warning';
      readonly permission: 'alarms' | 'exactAlarm';
    }
  /** Android 14+ : l'écran d'alarme ne s'affichera pas en plein écran. */
  | { readonly code: 'FULL_SCREEN_ALARM_DENIED'; readonly severity: 'warning' }
  /** Pas de localisation « Toujours » : pas de géorepérage si l'app est tuée. */
  | { readonly code: 'BACKGROUND_LOCATION_DENIED'; readonly severity: 'info' }
  /**
   * Ni localisation « Toujours » ni alarme système : si le système tue l'app,
   * plus rien ne peut sonner. Remplace BACKGROUND_LOCATION_DENIED et SAFETY_NET_UNAVAILABLE.
   */
  | {
      readonly code: 'NO_BACKGROUND_PROTECTION';
      readonly severity: 'warning';
      readonly permission: 'alarms' | 'exactAlarm';
    }
  /**
   * Notifications jamais demandées : à demander avant de partir. Sur Android 13+, sans elles,
   * l'alarme plein écran ne s'ouvre pas écran verrouillé. `preflightChecks` émet 'warning' ;
   * 'info' reste accepté par le type le temps que l'UI mette à jour ses tests.
   */
  | { readonly code: 'NOTIFICATIONS_NOT_REQUESTED'; readonly severity: 'warning' | 'info' }
  /** Alarme système jamais demandée : à demander pour activer le filet. */
  | {
      readonly code: 'SAFETY_NET_NOT_REQUESTED';
      readonly severity: 'info';
      readonly permission: 'alarms' | 'exactAlarm';
    }
  /** Optimisation de batterie active : le système peut tuer le suivi. */
  | { readonly code: 'BATTERY_OPTIMIZED'; readonly severity: 'info' };

export type PreflightCode = PreflightWarning['code'];

/** État connu des permissions ; une permission absente n'est pas signalée. */
export type PermissionSnapshot = Partial<Readonly<Record<PermissionKind, PermissionStatus>>>;

/** En dessous, le son risque de ne pas réveiller. */
export const LOW_MEDIA_VOLUME_THRESHOLD = 0.2;

const SEVERITY_ORDER: Readonly<Record<PreflightSeverity, number>> = {
  blocking: 0,
  warning: 1,
  info: 2,
};

export function preflightChecks(
  settings: AlarmSettings,
  route: AudioRoute,
  mediaVolume: number,
  permissions: PermissionSnapshot,
): readonly PreflightWarning[] {
  const warnings: PreflightWarning[] = [];
  const wantsSound = settings.output !== 'vibration';
  const soundPlays = wantsSound && (!settings.headphonesOnly || route.headphones);
  const headphonesSound = soundPlays && settings.headphonesOnly;
  const SAFETY_NET_PERMISSIONS = ['alarms', 'exactAlarm'] as const;
  const deniedNet = SAFETY_NET_PERMISSIONS.find((p) => permissions[p] === 'denied');
  const noAlways = permissions.locationAlways === 'denied';

  if (permissions.locationForeground === 'denied') {
    warnings.push({ code: 'LOCATION_DENIED', severity: 'blocking' });
  } else if (permissions.locationForeground === 'notDetermined') {
    warnings.push({ code: 'LOCATION_NOT_REQUESTED', severity: 'blocking' });
  }
  if (wantsSound && !soundPlays) {
    warnings.push({ code: 'NO_HEADPHONES', severity: 'warning', fallback: 'vibration' });
  }
  if (headphonesSound && Number.isFinite(mediaVolume) && mediaVolume < LOW_MEDIA_VOLUME_THRESHOLD) {
    warnings.push({ code: 'LOW_MEDIA_VOLUME', severity: 'warning', volume: mediaVolume });
  }
  if (permissions.notifications === 'denied') {
    warnings.push({ code: 'NOTIFICATIONS_DENIED', severity: 'warning' });
  } else if (permissions.notifications === 'notDetermined') {
    warnings.push({ code: 'NOTIFICATIONS_NOT_REQUESTED', severity: 'warning' });
  }
  if (deniedNet !== undefined && noAlways) {
    warnings.push({ code: 'NO_BACKGROUND_PROTECTION', severity: 'warning', permission: deniedNet });
  } else {
    for (const permission of SAFETY_NET_PERMISSIONS) {
      if (permissions[permission] === 'denied') {
        warnings.push({ code: 'SAFETY_NET_UNAVAILABLE', severity: 'warning', permission });
      }
    }
    if (noAlways) warnings.push({ code: 'BACKGROUND_LOCATION_DENIED', severity: 'info' });
  }
  for (const permission of SAFETY_NET_PERMISSIONS) {
    if (permissions[permission] === 'notDetermined') {
      warnings.push({ code: 'SAFETY_NET_NOT_REQUESTED', severity: 'info', permission });
    }
  }
  if (permissions.fullScreenIntent === 'denied') {
    warnings.push({ code: 'FULL_SCREEN_ALARM_DENIED', severity: 'warning' });
  }
  if (permissions.batteryOptimization === 'denied') {
    warnings.push({ code: 'BATTERY_OPTIMIZED', severity: 'info' });
  }

  return warnings.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
}

export const hasBlockingWarning = (warnings: readonly PreflightWarning[]): boolean =>
  warnings.some((w) => w.severity === 'blocking');

/** Faut-il ouvrir la feuille de contrôle (au moins un problème bloquant ou à confirmer) ? */
export const requiresConfirmation = (warnings: readonly PreflightWarning[]): boolean =>
  warnings.some((w) => w.severity !== 'info');
