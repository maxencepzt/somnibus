import { Pressable, View } from 'react-native';

import { lightHaptic } from '../feedback';
import { useTheme } from '../theme';
import { Text } from './Text';

export interface SegmentOption<T extends string | number> {
  readonly value: T;
  readonly label: string;
  /** Libellé lu, si le libellé visible ne suffit pas (« 1 arrêt avant »). */
  readonly accessibilityLabel?: string | undefined;
  readonly disabled?: boolean | undefined;
}

export interface SegmentedControlProps<T extends string | number> {
  readonly options: readonly SegmentOption<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  /** Nom du groupe pour les lecteurs d'écran. */
  readonly accessibilityLabel: string;
}

/**
 * Choix exclusif court (1/2/3 arrêts, 5/10/30 s). Segments de 56 pt ; le choix courant est marqué
 * par une coche et un texte gras en plus de la couleur. Passe à la ligne quand le texte grossit.
 */
export function SegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  accessibilityLabel,
}: SegmentedControlProps<T>) {
  const theme = useTheme();
  const { colors, spacing } = theme;

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}
    >
      {options.map((option) => {
        const selected = option.value === value;
        const disabled = option.disabled === true;
        return (
          <Pressable
            key={String(option.value)}
            accessibilityRole="radio"
            accessibilityLabel={option.accessibilityLabel ?? option.label}
            accessibilityState={{ checked: selected, disabled }}
            disabled={disabled}
            onPress={() => {
              if (selected) return;
              lightHaptic();
              onChange(option.value);
            }}
            style={({ pressed }) => ({
              flexGrow: 1,
              flexBasis: theme.largeText ? '100%' : 0,
              minWidth: theme.touch.row,
              minHeight: theme.touch.row,
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: spacing.sm,
              borderRadius: theme.radii.sm,
              borderWidth: selected ? 3 : 1,
              borderColor: selected ? colors.accent : colors.border,
              backgroundColor: selected
                ? colors.accent
                : pressed
                  ? colors.surfaceRaised
                  : colors.surface,
              opacity: disabled ? 0.45 : 1,
            })}
          >
            <Text
              variant={selected ? 'headline' : 'body'}
              color={selected ? 'onAccent' : 'text'}
              align="center"
            >
              {selected ? `✓ ${option.label}` : option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
