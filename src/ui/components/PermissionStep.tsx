import { View } from 'react-native';

import { useTheme } from '../theme';
import { LinkButton } from './LinkButton';
import { PrimaryButton } from './PrimaryButton';
import { Screen } from './Screen';
import { Text } from './Text';

export interface PermissionStepProps {
  readonly step: number;
  readonly total: number;
  /** Grand glyphe d'illustration (décoratif). */
  readonly illustration: string;
  readonly title: string;
  readonly body: string;
  /** Message après un refus : ce qui ne marchera pas. Affiché en plus du corps. */
  readonly deniedMessage?: string | undefined;
  readonly primaryLabel: string;
  readonly onPrimary: () => void;
  readonly primaryHint?: string | undefined;
  readonly secondaryLabel?: string | undefined;
  readonly onSecondary?: (() => void) | undefined;
  readonly testID?: string | undefined;
}

/**
 * Gabarit d'une étape d'onboarding : on explique AVANT la demande système, une permission par écran.
 */
export function PermissionStep({
  step,
  total,
  illustration,
  title,
  body,
  deniedMessage,
  primaryLabel,
  onPrimary,
  primaryHint,
  secondaryLabel,
  onSecondary,
  testID,
}: PermissionStepProps) {
  const theme = useTheme();
  const { spacing, colors } = theme;

  return (
    <Screen
      testID={testID}
      footer={
        <>
          <PrimaryButton label={primaryLabel} onPress={onPrimary} accessibilityHint={primaryHint} />
          {secondaryLabel !== undefined && onSecondary !== undefined ? (
            <LinkButton label={secondaryLabel} onPress={onSecondary} />
          ) : null}
        </>
      }
    >
      <Text
        variant="bodyStrong"
        color="textMuted"
        align="right"
        accessibilityLabel={`Étape ${step} sur ${total}`}
      >
        {`${step} / ${total}`}
      </Text>
      <View
        style={{ alignItems: 'center', paddingVertical: spacing.lg }}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Text variant="display" maxFontSizeMultiplier={1}>
          {illustration}
        </Text>
      </View>
      <Text variant="title" accessibilityRole="header">
        {title}
      </Text>
      <Text>{body}</Text>
      {deniedMessage !== undefined ? (
        <View
          accessibilityLiveRegion="polite"
          style={{
            padding: spacing.md,
            borderRadius: theme.radii.md,
            backgroundColor: colors.warningSurface,
          }}
        >
          <Text variant="bodyStrong" color="onWarningSurface">
            {deniedMessage}
          </Text>
        </View>
      ) : null}
    </Screen>
  );
}
