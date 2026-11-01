import { Pressable, View } from 'react-native';

import { useTheme } from '../theme';
import { Text } from './Text';

export interface NavRowProps {
  readonly label: string;
  /** Valeur courante affichée sous le libellé (« vibration + écouteurs »). */
  readonly value?: string | undefined;
  readonly onPress: () => void;
  readonly accessibilityHint?: string | undefined;
}

/** Ligne qui mène ailleurs (« Alarme ›», « Modifier le départ › »), 56 pt minimum. */
export function NavRow({ label, value, onPress, accessibilityHint }: NavRowProps) {
  const theme = useTheme();
  const { colors, spacing } = theme;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value !== undefined ? `${label} : ${value}` : label}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: theme.touch.row,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm,
        paddingHorizontal: spacing.xs,
        paddingVertical: spacing.xs,
        borderRadius: theme.radii.sm,
        backgroundColor: pressed ? colors.surfaceRaised : 'transparent',
      })}
    >
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{label}</Text>
        {value !== undefined ? <Text color="textMuted">{value}</Text> : null}
      </View>
      <Text variant="title" color="accentText" maxFontSizeMultiplier={1.2}>
        ›
      </Text>
    </Pressable>
  );
}
