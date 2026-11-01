import { Pressable } from 'react-native';

import { useTheme, type ColorTokens } from '../theme';
import { Text } from './Text';

export interface IconButtonProps {
  /** Glyphe affiché (« ‹ », « ⚙︎ »). Masqué aux lecteurs d'écran. */
  readonly glyph: string;
  /** Obligatoire : c'est la seule information pour VoiceOver/TalkBack. */
  readonly accessibilityLabel: string;
  readonly accessibilityHint?: string | undefined;
  readonly onPress: () => void;
  readonly color?: keyof ColorTokens | undefined;
  readonly testID?: string | undefined;
}

/** Bouton carré de 48 pt portant un glyphe. */
export function IconButton({
  glyph,
  accessibilityLabel,
  accessibilityHint,
  onPress,
  color = 'text',
  testID,
}: IconButtonProps) {
  const theme = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      style={({ pressed }) => ({
        width: theme.touch.min,
        height: theme.touch.min,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: theme.radii.sm,
        backgroundColor: pressed ? theme.colors.surfaceRaised : 'transparent',
      })}
    >
      <Text
        variant="title"
        color={color}
        maxFontSizeMultiplier={1.4}
        importantForAccessibility="no"
        accessibilityElementsHidden
      >
        {glyph}
      </Text>
    </Pressable>
  );
}
