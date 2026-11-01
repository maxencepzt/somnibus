import { PermissionStep } from '../components/PermissionStep';

export type OnboardingPermission = 'location' | 'notifications' | 'alarms' | 'battery';

export interface OnboardingScreenProps {
  readonly permission: OnboardingPermission;
  /** Position de l'étape (1-based) et nombre d'étapes (3 sur iOS, 4 sur Android). */
  readonly step: number;
  readonly total: number;
  /** `notAsked` : on explique puis on demande. `denied` : on dit ce qui ne marchera pas. */
  readonly status: 'notAsked' | 'denied';
  readonly platform: 'ios' | 'android';
  /** Fabricant en minuscules (« samsung », « oneplus ») pour les consignes batterie. */
  readonly manufacturer?: string | undefined;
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

function copyFor(
  permission: OnboardingPermission,
  platform: 'ios' | 'android',
  manufacturer: string | undefined,
): Copy {
  switch (permission) {
    case 'location':
      return {
        illustration: '📍',
        title: 'Suivre ton trajet',
        body: "Pour savoir quand tu approches, Somnibus suit ta position pendant le trajet, même écran verrouillé. Rien n'est envoyé nulle part.",
        denied:
          "Sans la localisation, Somnibus ne peut pas savoir où tu es. Seule l'alarme de secours à heure fixe fonctionnera.",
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
        body:
          platform === 'ios'
            ? "Si la position se perd sous terre, une vraie alarme de l'iPhone sonne à l'heure prévue."
            : "Si la position se perd sous terre, une alarme sonne à l'heure prévue. Android doit autoriser les alarmes exactes.",
        denied:
          "Sans cette autorisation, pas d'alarme de secours : si la position se perd, rien ne te réveillera à l'heure.",
      };
    case 'battery':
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
      onPrimary={denied ? onOpenSettings : onAllow}
      secondaryLabel={denied ? 'Continuer' : 'Plus tard'}
      onSecondary={denied ? onContinue : onLater}
    />
  );
}
