import type { PermissionKind } from '@/domain/ports';

import { PermissionStep } from '../components/PermissionStep';

/** Une étape par permission, dans l'ordre des wireframes. */
export type OnboardingPermission = PermissionKind;

export interface OnboardingScreenProps {
  readonly permission: OnboardingPermission;
  /** Position de l'étape (1-based) et nombre d'étapes. */
  readonly step: number;
  readonly total: number;
  /** `notAsked` : on explique puis on demande. `denied` : on dit ce qui ne marchera pas. */
  readonly status: 'notAsked' | 'denied';
  readonly platform: 'ios' | 'android';
  /** Fabricant en minuscules (« samsung », « oneplus ») pour les consignes batterie. */
  readonly manufacturer?: string | undefined;
  /** Demande système en cours : bouton inactif. */
  readonly busy?: boolean | undefined;
  /** Déclenche la demande système. */
  readonly onAllow: () => void;
  readonly onLater: () => void;
  readonly onOpenSettings: () => void;
  /** Étape suivante après un refus. */
  readonly onContinue: () => void;
}

interface Copy {
  readonly illustration: string;
  readonly title: string;
  readonly body: string;
  readonly denied: string;
}

const SAFETY_NET_DENIED =
  "Sans cette autorisation, pas d'alarme de secours : si la position se perd, rien ne te réveillera à l'heure.";

function copyFor(
  permission: OnboardingPermission,
  platform: 'ios' | 'android',
  manufacturer: string | undefined,
): Copy {
  switch (permission) {
    case 'locationForeground':
      return {
        illustration: '📍',
        title: 'Suivre ton trajet',
        body: "Pour savoir quand tu approches, Somnibus suit ta position pendant le trajet, même écran verrouillé. Rien n'est envoyé nulle part.",
        denied:
          "Sans la localisation, Somnibus ne peut pas savoir où tu es. Seule l'alarme de secours à heure fixe fonctionnera.",
      };
    case 'locationAlways':
      return {
        illustration: '🛰️',
        title: 'Même si l’app est fermée',
        body:
          platform === 'ios'
            ? "Choisis « Toujours ». Si iOS ferme Somnibus pendant le trajet, il le relance à l'approche de ta station pour sonner."
            : "Choisis « Toujours autoriser ». Si Android ferme Somnibus pendant le trajet, l'alarme sonne quand même à l'approche de ta station.",
        denied:
          "Sans « Toujours », si le téléphone ferme Somnibus en route, seule l'alarme de secours sonnera.",
      };
    case 'notifications':
      return {
        illustration: '🔔',
        title: 'Te prévenir',
        body: "Les notifications montrent le trajet sur l'écran verrouillé et affichent l'alarme en grand.",
        denied:
          "Sans notifications, le trajet n'apparaîtra pas sur l'écran verrouillé et l'alarme risque de rester discrète.",
      };
    case 'alarms':
      return {
        illustration: '⏰',
        title: 'Alarme de secours',
        body: "Si la position se perd sous terre, une vraie alarme de l'iPhone sonne à l'heure prévue.",
        denied: SAFETY_NET_DENIED,
      };
    case 'exactAlarm':
      return {
        illustration: '⏰',
        title: 'Alarme de secours',
        body: "Si la position se perd sous terre, une alarme sonne à l'heure prévue. Android doit autoriser les alarmes exactes.",
        denied: SAFETY_NET_DENIED,
      };
    case 'fullScreenIntent':
      return {
        illustration: '📣',
        title: 'Alarme plein écran',
        body: "Pour que l'alarme s'affiche en grand, même écran verrouillé, Android demande ton accord.",
        denied: "L'alarme sonnera, mais restera une simple notification sur l'écran verrouillé.",
      };
    case 'batteryOptimization':
      return {
        illustration: '🔋',
        title: 'Rester actif',
        body: `Android peut couper Somnibus pour économiser la batterie. Autorise-le à tourner pendant le trajet.${batteryHint(manufacturer)}`,
        denied: 'Android risque de couper le suivi en plein trajet, et le réveil avec.',
      };
  }
}

function batteryHint(manufacturer: string | undefined): string {
  switch (manufacturer) {
    case 'samsung':
      return '\n\nSur Samsung : Paramètres › Batterie › Limites d’utilisation en arrière-plan › Applis jamais en veille › ajoute Somnibus.';
    case 'oneplus':
      return '\n\nSur OnePlus : Paramètres › Batterie › Optimisation de la batterie › Somnibus › Ne pas optimiser.';
    default:
      return '';
  }
}

/** Onboarding (wireframe 10) : une permission par écran, expliquée avant la demande système. */
export function OnboardingScreen({
  permission,
  step,
  total,
  status,
  platform,
  manufacturer,
  busy = false,
  onAllow,
  onLater,
  onOpenSettings,
  onContinue,
}: OnboardingScreenProps) {
  const copy = copyFor(permission, platform, manufacturer);
  const denied = status === 'denied';

  return (
    <PermissionStep
      step={step}
      total={total}
      illustration={copy.illustration}
      title={copy.title}
      body={copy.body}
      deniedMessage={denied ? copy.denied : undefined}
      primaryLabel={denied ? 'Ouvrir les réglages' : 'Autoriser'}
      primaryHint={denied ? undefined : 'Le téléphone va te demander la permission.'}
      onPrimary={denied ? onOpenSettings : busy ? () => undefined : onAllow}
      secondaryLabel={denied ? 'Continuer' : 'Plus tard'}
      onSecondary={denied ? onContinue : onLater}
    />
  );
}
