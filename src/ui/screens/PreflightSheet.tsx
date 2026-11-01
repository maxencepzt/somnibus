import { View } from 'react-native';

import { LinkButton } from '../components/LinkButton';
import { PrimaryButton } from '../components/PrimaryButton';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { useTheme } from '../theme';

export interface PreflightIssueView {
  readonly id: string;
  /** Glyphe décoratif (🎧, 🔇, 📍, 🔔). */
  readonly icon: string;
  /** « Aucun écouteur connecté ». */
  readonly title: string;
  /** Conséquence, en une ou deux phrases. */
  readonly message: string;
  /** Empêche le départ (localisation refusée). */
  readonly blocking: boolean;
}

export interface PreflightSheetProps {
  readonly visible: boolean;
  readonly issues: readonly PreflightIssueView[];
  /** Libellé du départ malgré tout : « Partir en vibration », « Partir quand même ». */
  readonly proceedLabel?: string | undefined;
  /** « Choisir une autre alarme », « Corriger », « Ouvrir les réglages ». */
  readonly fixLabel?: string | undefined;
  /** Départ en cours : boutons inactifs. */
  readonly busy?: boolean | undefined;
  readonly onProceed: () => void;
  readonly onFix: () => void;
  readonly onDismiss: () => void;
}

/**
 * Contrôle avant départ (wireframe 5), affiché seulement s'il y a un problème.
 * Problème bloquant : pas de bouton « partir », seulement « corriger ».
 */
export function PreflightSheet({
  visible,
  issues,
  proceedLabel = 'Partir quand même',
  fixLabel = 'Corriger',
  busy = false,
  onProceed,
  onFix,
  onDismiss,
}: PreflightSheetProps) {
  const { spacing } = useTheme();
  const blocking = issues.some((issue) => issue.blocking);

  return (
    <Sheet visible={visible} onDismiss={onDismiss} testID="preflight-sheet">
      {issues.map((issue) => (
        <View key={issue.id} style={{ gap: spacing.xs }}>
          <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
            <Text
              variant="title"
              maxFontSizeMultiplier={1.2}
              accessibilityElementsHidden
              importantForAccessibility="no"
            >
              {issue.icon}
            </Text>
            <Text variant="headline" accessibilityRole="header" style={{ flex: 1 }}>
              {issue.title}
            </Text>
          </View>
          <Text>{issue.message}</Text>
          {issue.blocking ? (
            <Text variant="bodyStrong" color="danger">
              Le trajet ne peut pas démarrer.
            </Text>
          ) : null}
        </View>
      ))}

      <View style={{ gap: spacing.xs, paddingTop: spacing.sm }}>
        {blocking ? (
          <PrimaryButton label={fixLabel} onPress={onFix} busy={busy} />
        ) : (
          <>
            <PrimaryButton label={proceedLabel} onPress={onProceed} busy={busy} />
            <LinkButton label={fixLabel} onPress={onFix} />
          </>
        )}
      </View>
    </Sheet>
  );
}
