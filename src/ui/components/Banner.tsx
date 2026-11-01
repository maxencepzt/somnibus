import { Pressable, View } from 'react-native';

import { useTheme } from '../theme';
import { Text } from './Text';

export interface BannerProps {
  readonly title: string;
  readonly message?: string | undefined;
  /** `warning` : quelque chose ne marchera pas. `info` : simple information (trajet lancé…). */
  readonly tone?: 'warning' | 'info' | undefined;
  readonly actionLabel?: string | undefined;
  readonly onAction?: (() => void) | undefined;
  readonly actionHint?: string | undefined;
  readonly testID?: string | undefined;
}

/** Bandeau dans le flux de la page. Le ton est dit en texte (« Attention »), pas seulement en couleur. */
export function Banner({
  title,
  message,
  tone = 'warning',
  actionLabel,
  onAction,
  actionHint,
  testID,
}: BannerProps) {
  const theme = useTheme();
  const { colors, spacing } = theme;
  const warning = tone === 'warning';
  const fg = warning ? 'onWarningSurface' : 'text';
  const spoken = [warning ? `Attention : ${title}` : title, message].filter(Boolean).join('. ');

  return (
    <View
      testID={testID}
      style={{
        backgroundColor: warning ? colors.warningSurface : colors.surface,
        borderRadius: theme.radii.md,
        borderWidth: 1,
        borderColor: colors.border,
        padding: spacing.md,
        gap: spacing.xs,
      }}
    >
      <View
        accessible
        accessibilityLabel={spoken}
        style={{ flexDirection: 'row', gap: spacing.xs }}
      >
        {warning ? (
          <Text variant="bodyStrong" color={fg}>
            ⚠
          </Text>
        ) : null}
        <View style={{ flex: 1, gap: spacing.xxs }}>
          <Text variant="bodyStrong" color={fg}>
            {title}
          </Text>
          {message !== undefined ? <Text color={fg}>{message}</Text> : null}
        </View>
      </View>
      {actionLabel !== undefined && onAction !== undefined ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          accessibilityHint={actionHint}
          onPress={onAction}
          style={({ pressed }) => ({
            minHeight: theme.touch.min,
            justifyContent: 'center',
            alignSelf: 'flex-start',
            paddingHorizontal: spacing.sm,
            marginLeft: spacing.lg - spacing.sm,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Text variant="bodyStrong" color={fg} style={{ textDecorationLine: 'underline' }}>
            {`${actionLabel} ›`}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
