import {
  Text as RNText,
  type TextProps as RNTextProps,
  type StyleProp,
  type TextStyle,
} from 'react-native';

import { useTheme, type ColorTokens, type TypeVariant } from '../theme';

export interface TextProps extends Omit<RNTextProps, 'style'> {
  /** Style typographique. Par défaut `body`. */
  readonly variant?: TypeVariant | undefined;
  /** Couleur sémantique du thème. Par défaut `text`. */
  readonly color?: keyof ColorTokens | undefined;
  readonly align?: TextStyle['textAlign'] | undefined;
  readonly style?: StyleProp<TextStyle> | undefined;
}

/**
 * Texte typographique. Suit la taille dynamique du système (`allowFontScaling`), avec un plafond
 * pour les styles géants (`display`, `alarm`, `title`) afin qu'ils restent à l'écran.
 */
export function Text({
  variant = 'body',
  color = 'text',
  align,
  style,
  maxFontSizeMultiplier,
  ...rest
}: TextProps) {
  const theme = useTheme();
  const type = theme.typography[variant];
  const textStyle: TextStyle = {
    color: theme.colors[color],
    fontSize: type.fontSize,
    lineHeight: type.lineHeight,
    fontWeight: type.fontWeight,
    ...('letterSpacing' in type ? { letterSpacing: type.letterSpacing } : null),
    ...(align !== undefined ? { textAlign: align } : null),
  };
  const cap =
    maxFontSizeMultiplier ?? ('maxFontSizeMultiplier' in type ? type.maxFontSizeMultiplier : 0);
  return <RNText {...rest} maxFontSizeMultiplier={cap} style={[textStyle, style]} />;
}
