import { ActivityIndicator, View } from 'react-native';

import { LinkButton } from '../components/LinkButton';
import { PrimaryButton } from '../components/PrimaryButton';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import { useTheme } from '../theme';

export interface StatusScreenProps {
  /** `loading` : indicateur discret. `error` : message en clair. */
  readonly kind: 'loading' | 'error' | 'info';
  readonly title?: string | undefined;
  readonly message?: string | undefined;
  /** Détail technique (affiché en petit, pour un rapport). */
  readonly detail?: string | undefined;
  readonly actionLabel?: string | undefined;
  readonly onAction?: (() => void) | undefined;
  readonly onBack?: (() => void) | undefined;
}

/** Écran sobre de chargement, d'erreur ou d'information, sur le fond du thème. */
export function StatusScreen({
  kind,
  title,
  message,
  detail,
  actionLabel,
  onAction,
  onBack,
}: StatusScreenProps) {
  const { colors, spacing } = useTheme();
  const hasAction = actionLabel !== undefined && onAction !== undefined;
  return (
    <Screen
      onBack={onBack}
      footer={
        hasAction && kind !== 'loading' ? (
          <PrimaryButton label={actionLabel} onPress={onAction} />
        ) : undefined
      }
    >
      <View
        style={{ flexGrow: 1, justifyContent: 'center', gap: spacing.md, paddingTop: spacing.xxl }}
        accessibilityLiveRegion="polite"
      >
        {kind === 'loading' ? (
          <ActivityIndicator
            color={colors.textMuted}
            accessibilityLabel={message ?? 'Chargement'}
          />
        ) : null}
        {title !== undefined ? (
          <Text variant="title" accessibilityRole="header" align="center">
            {title}
          </Text>
        ) : null}
        {message !== undefined ? (
          <Text color={kind === 'loading' ? 'textMuted' : 'text'} align="center">
            {message}
          </Text>
        ) : null}
        {detail !== undefined ? (
          <Text variant="caption" color="textMuted" align="center" selectable>
            {detail}
          </Text>
        ) : null}
        {hasAction && kind === 'loading' ? (
          <LinkButton label={actionLabel} onPress={onAction} />
        ) : null}
      </View>
    </Screen>
  );
}
