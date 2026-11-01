import { Pressable, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '../theme';
import { Text } from './Text';

export interface LinkButtonProps {
  readonly label: string;
  readonly onPress: () => void;
  readonly accessibilityLabel?: string;
  readonly accessibilityHint?: string;
  readonly align?: 'start' | 'center';
  /** Ton du texte : accent (par défaut) ou danger. */
  readonly tone?: 'accent' | 'danger';
  readonly style?: StyleProp<ViewStyle>;
  readonly testID?: string;
}

/** Action secondaire discrète (« Plus tard », « Corriger › »), zone tactile ≥ 48 pt. */
export function LinkButton({
  label,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  align = 'center',
  tone = 'accent',
  style,
  testID,
}: LinkButtonProps) {
  const theme = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [
        {
          minHeight: theme.touch.min,
          minWidth: theme.touch.min,
          justifyContent: 'center',
          alignSelf: align === 'center' ? 'center' : 'flex-start',
          paddingHorizontal: theme.spacing.sm,
          opacity: pressed ? 0.7 : 1,
        },
        style,
      ]}
    >
      <Text
        variant="bodyStrong"
        color={tone === 'danger' ? 'danger' : 'accentText'}
        align={align === 'center' ? 'center' : 'left'}
        style={{ textDecorationLine: 'underline' }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
