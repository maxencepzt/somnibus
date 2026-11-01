import { Pressable, View } from 'react-native';

import { lightHaptic } from '../feedback';
import { useTheme } from '../theme';
import { Text } from './Text';

export interface CheckRowProps {
  readonly label: string;
  readonly description?: string | undefined;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly disabled?: boolean | undefined;
}

/** Case à cocher pleine ligne (56 pt). La coche est dessinée ET dite (« coché »). */
export function CheckRow({
  label,
  description,
  checked,
  onChange,
  disabled = false,
}: CheckRowProps) {
  const theme = useTheme();
  const { colors, spacing } = theme;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={description !== undefined ? `${label}. ${description}` : label}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={() => {
        lightHaptic();
        onChange(!checked);
      }}
      style={({ pressed }) => ({
        minHeight: theme.touch.row,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm,
        paddingHorizontal: spacing.xs,
        paddingVertical: spacing.xs,
        borderRadius: theme.radii.sm,
        backgroundColor: pressed ? colors.surfaceRaised : 'transparent',
        opacity: disabled ? 0.45 : 1,
      })}
    >
      <View
        style={{
          width: 28,
          height: 28,
          borderRadius: 6,
          borderWidth: 2,
          borderColor: checked ? colors.accent : colors.border,
          backgroundColor: checked ? colors.accent : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {checked ? (
          <Text variant="bodyStrong" color="onAccent" maxFontSizeMultiplier={1}>
            ✓
          </Text>
        ) : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{label}</Text>
        {description !== undefined ? (
          <Text variant="caption" color="textMuted">
            {description}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
