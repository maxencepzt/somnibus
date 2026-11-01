import type { PermissionKind, PreflightWarning } from '@/domain';

import type { PreflightIssueView } from '../screens/PreflightSheet';

/** Texte de la feuille de contrôle pour chaque avertissement. */
export function preflightIssueOf(warning: PreflightWarning): PreflightIssueView {
  const blocking = warning.severity === 'blocking';
  switch (warning.code) {
    case 'LOCATION_DENIED':
      return {
        id: warning.code,
        icon: '📍',
        title: 'Localisation refusée',
        message: 'Sans ta position, Somnibus ne peut pas savoir quand tu approches.',
        blocking,
      };
    case 'LOCATION_NOT_REQUESTED':
      return {
        id: warning.code,
        icon: '📍',
        title: 'Localisation pas encore autorisée',
        message: 'Autorise la localisation pour que Somnibus suive le trajet.',
        blocking,
      };
    case 'NO_HEADPHONES':
      return {
        id: warning.code,
        icon: '🎧',
        title: 'Aucun écouteur connecté',
        message: 'En mode « écouteurs seulement », tu seras réveillé par vibration uniquement.',
        blocking,
      };
    case 'LOW_MEDIA_VOLUME':
      return {
        id: warning.code,
        icon: '🔈',
        title: `Volume média à ${Math.round(warning.volume * 100)} %`,
        message: 'Le son risque de ne pas te réveiller. Monte le volume avant de partir.',
        blocking,
      };
    case 'NOTIFICATIONS_DENIED':
      return {
        id: warning.code,
        icon: '🔔',
        title: 'Notifications refusées',
        message: "Le trajet n'apparaîtra pas sur l'écran verrouillé et l'alarme restera discrète.",
        blocking,
      };
    case 'SAFETY_NET_UNAVAILABLE':
      return {
        id: warning.code,
        icon: '⏰',
        title: 'Pas d’alarme de secours',
        message: 'Si la position se perd sous terre, aucune alarme ne sonnera à l’heure prévue.',
        blocking,
      };
    case 'FULL_SCREEN_ALARM_DENIED':
      return {
        id: warning.code,
        icon: '📣',
        title: 'Alarme plein écran refusée',
        message: "L'alarme sonnera, mais restera une simple notification.",
        blocking,
      };
    case 'BACKGROUND_LOCATION_DENIED':
      return {
        id: warning.code,
        icon: '🛰️',
        title: 'Localisation « Toujours » désactivée',
        message: "Si le téléphone ferme Somnibus, seule l'alarme de secours sonnera.",
        blocking,
      };
    case 'NO_BACKGROUND_PROTECTION':
      return {
        id: warning.code,
        icon: '🛰️',
        title: 'Aucune protection si l’app est fermée',
        message:
          'Ni localisation « Toujours » ni alarme de secours : si le téléphone ferme Somnibus pendant le trajet, rien ne sonnera.',
        blocking,
      };
    case 'NOTIFICATIONS_NOT_REQUESTED':
      return {
        id: warning.code,
        icon: '🔔',
        title: 'Notifications pas encore autorisées',
        message: "Autorise-les pour voir le trajet sur l'écran verrouillé.",
        blocking,
      };
    case 'SAFETY_NET_NOT_REQUESTED':
      return {
        id: warning.code,
        icon: '⏰',
        title: 'Alarme de secours pas encore autorisée',
        message: 'Autorise-la pour qu’une alarme sonne même si la position se perd.',
        blocking,
      };
    case 'BATTERY_OPTIMIZED':
      return {
        id: warning.code,
        icon: '🔋',
        title: 'Économie de batterie active',
        message: 'Android peut couper le suivi en plein trajet.',
        blocking,
      };
  }
}

/** Ce que fait le bouton « corriger » de la feuille, selon le problème principal. */
export type PreflightFix =
  | { readonly kind: 'request'; readonly permission: PermissionKind; readonly label: string }
  | { readonly kind: 'settings'; readonly permission: PermissionKind; readonly label: string }
  | { readonly kind: 'alarmSettings'; readonly label: string };

export function preflightFixOf(warnings: readonly PreflightWarning[]): PreflightFix {
  const main = warnings.find((w) => w.severity !== 'info') ?? warnings[0];
  switch (main?.code) {
    case 'LOCATION_NOT_REQUESTED':
      return {
        kind: 'request',
        permission: 'locationForeground',
        label: 'Autoriser la localisation',
      };
    case 'LOCATION_DENIED':
      return { kind: 'settings', permission: 'locationForeground', label: 'Ouvrir les réglages' };
    case 'NOTIFICATIONS_DENIED':
      return { kind: 'settings', permission: 'notifications', label: 'Ouvrir les réglages' };
    case 'NOTIFICATIONS_NOT_REQUESTED':
      return { kind: 'request', permission: 'notifications', label: 'Autoriser les notifications' };
    case 'SAFETY_NET_UNAVAILABLE':
      return { kind: 'settings', permission: main.permission, label: 'Ouvrir les réglages' };
    case 'NO_BACKGROUND_PROTECTION':
      return { kind: 'settings', permission: 'locationAlways', label: 'Ouvrir les réglages' };
    case 'FULL_SCREEN_ALARM_DENIED':
      return { kind: 'settings', permission: 'fullScreenIntent', label: 'Ouvrir les réglages' };
    default:
      return { kind: 'alarmSettings', label: 'Choisir une autre alarme' };
  }
}

/** « Partir en vibration » quand l'alarme bascule en vibration seule, sinon « Partir quand même ». */
export function proceedLabelOf(warnings: readonly PreflightWarning[]): string {
  return warnings.some((w) => w.code === 'NO_HEADPHONES')
    ? 'Partir en vibration'
    : 'Partir quand même';
}
