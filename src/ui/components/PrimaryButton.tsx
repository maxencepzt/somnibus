import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { lightHaptic } from '../feedback';
import { useTheme } from '../theme';
import { Text } from './Text';

export interface PrimaryButtonProps {
  readonly label: string;
  readonly onPress: () => void;
  /** `primary` : action principale de l'écran (une seule). `secondary` : alternative visible. */
  readonly variant?: 'primary' | 'secondary' | undefined;
  readonly disabled?: boolean | undefined;
  /** Action en cours : inactif et annoncé « occupé ». */
  readonly busy?: boolean | undefined;
  readonly accessibilityLabel?: string | undefined;
  readonly accessibilityHint?: string | undefined;
  /** Retour haptique léger à l'appui. Activé par défaut. */
  readonly haptic?: boolean | undefined;
  readonly style?: StyleProp<ViewStyle> | undefined;
  readonly testID?: string | undefined;
}

/** Bouton pleine largeur de 64 pt minimum, pour le bas de l'écran (zone du pouce). */
export function PrimaryButton({
  label,
  onPress,
  variant = 'primary',
  disabled: disabledProp = false,
  busy = false,
  accessibilityLabel,
  accessibilityHint,
  haptic = true,
  style,
  testID,
}: PrimaryButtonProps) {
  const theme = useTheme();
  const { colors } = theme;
  const primary = variant === 'primary';
  const disabled = disabledProp || busy;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      onPress={() => {
        if (haptic) lightHaptic();
        onPress();
      }}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: theme.touch.primary,
          borderRadius: theme.radii.md,
          paddingHorizontal: theme.spacing.lg,
          paddingVertical: theme.spacing.sm,
          backgroundColor: primary ? colors.accent : colors.surfaceRaised,
          borderColor: primary ? colors.accent : colors.border,
          opacity: disabled ? 0.45 : pressed ? 0.82 : 1,
        },
        style,
      ]}
    >
      <Text variant="button" color={primary ? 'onAccent' : 'text'} align="center">
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
});
