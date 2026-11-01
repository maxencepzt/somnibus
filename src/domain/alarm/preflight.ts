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
  /** Volume média trop bas pour entendre le son. */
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

  if (permissions.locationForeground === 'denied') {
    warnings.push({ code: 'LOCATION_DENIED', severity: 'blocking' });
  } else if (permissions.locationForeground === 'notDetermined') {
    warnings.push({ code: 'LOCATION_NOT_REQUESTED', severity: 'blocking' });
  }
  if (wantsSound && !soundPlays) {
    warnings.push({ code: 'NO_HEADPHONES', severity: 'warning', fallback: 'vibration' });
  }
  if (soundPlays && Number.isFinite(mediaVolume) && mediaVolume < LOW_MEDIA_VOLUME_THRESHOLD) {
    warnings.push({ code: 'LOW_MEDIA_VOLUME', severity: 'warning', volume: mediaVolume });
  }
  if (permissions.notifications === 'denied') {
    warnings.push({ code: 'NOTIFICATIONS_DENIED', severity: 'warning' });
  }
  for (const permission of ['alarms', 'exactAlarm'] as const) {
    if (permissions[permission] === 'denied') {
      warnings.push({ code: 'SAFETY_NET_UNAVAILABLE', severity: 'warning', permission });
    }
  }
  if (permissions.fullScreenIntent === 'denied') {
    warnings.push({ code: 'FULL_SCREEN_ALARM_DENIED', severity: 'warning' });
  }
  if (permissions.locationAlways === 'denied') {
    warnings.push({ code: 'BACKGROUND_LOCATION_DENIED', severity: 'info' });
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
