import * as Haptics from 'expo-haptics';

/** Retour haptique léger sur une action importante. N'échoue jamais. */
export function lightHaptic(): void {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
}

/** Retour haptique de confirmation (arrêt confirmé, réveil acquitté). */
export function confirmHaptic(): void {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
}
