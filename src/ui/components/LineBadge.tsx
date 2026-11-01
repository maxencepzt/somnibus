import { View } from 'react-native';

import type { PlannedLine } from '@/domain/planning/types';

import { readableTextOn, useTheme } from '../theme';
import { Text } from './Text';

/** Ce qu'il faut savoir d'une ligne pour l'afficher. `textColor` (des données) est indicatif. */
export type LineBadgeLine = Pick<PlannedLine, 'shortName' | 'mode' | 'color'> & {
  readonly textColor?: string | undefined;
};

const SIZES = { sm: 32, md: 40, lg: 56 } as const;

/** « 3b » → « 3 bis ». */
function spokenShortName(shortName: string): string {
  const bis = /^(\d+)\s*b(is)?$/i.exec(shortName.trim());
  return bis ? `${bis[1]} bis` : shortName;
}

/** Libellé lu par VoiceOver/TalkBack : « Métro ligne 1 », « RER B », « Tram T3a ». */
export function lineAccessibilityLabel(line: Pick<PlannedLine, 'shortName' | 'mode'>): string {
  const name = spokenShortName(line.shortName);
  switch (line.mode) {
    case 'metro':
      return `Métro ligne ${name}`;
    case 'rer':
      return `RER ${name}`;
    case 'train':
      return `Train ligne ${name}`;
    case 'tram':
      return `Tram ${name}`;
    case 'bus':
      return `Bus ${name}`;
  }
}

export interface LineBadgeProps {
  readonly line: LineBadgeLine;
  readonly size?: keyof typeof SIZES | undefined;
  /**
   * Le parent porte déjà le libellé (carte, bouton) : le badge est masqué aux lecteurs d'écran
   * pour ne pas être lu deux fois.
   */
  readonly decorative?: boolean | undefined;
}

/**
 * Pastille de ligne : couleur officielle ET numéro ou lettre (la couleur n'est jamais seule).
 * Rond pour le métro, carré arrondi pour RER et trains, comme la signalétique IDFM.
 * Le texte est noir ou blanc selon le contraste réel avec la couleur de ligne.
 */
export function LineBadge({ line, size = 'md', decorative = false }: LineBadgeProps) {
  const theme = useTheme();
  const side = SIZES[size];
  const round = line.mode === 'metro';
  const foreground = readableTextOn(line.color, line.textColor);

  return (
    <View
      accessible={!decorative}
      accessibilityRole={decorative ? undefined : 'text'}
      accessibilityLabel={decorative ? undefined : lineAccessibilityLabel(line)}
      importantForAccessibility={decorative ? 'no-hide-descendants' : 'yes'}
      accessibilityElementsHidden={decorative}
      style={{
        minWidth: side,
        minHeight: side,
        paddingHorizontal: line.shortName.length > 2 ? theme.spacing.xs : 0,
        borderRadius: round ? side / 2 : theme.radii.sm,
        backgroundColor: line.color,
        borderWidth: 1,
        borderColor: theme.colors.border,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        variant={size === 'sm' ? 'bodyStrong' : 'headline'}
        maxFontSizeMultiplier={1.5}
        style={{ color: foreground, fontWeight: '800', fontSize: Math.round(side * 0.45) }}
      >
        {line.shortName}
      </Text>
    </View>
  );
}
