import { Pressable, View } from 'react-native';

import { useTheme } from '../theme';
import { Text } from './Text';

export interface StationRowProps {
  readonly name: string;
  readonly onPress: () => void;
  /** Station la plus proche de la position : marquée « ici » en toutes lettres. */
  readonly isHere?: boolean | undefined;
  /** Mention complémentaire (« départ actuel »). */
  readonly note?: string | undefined;
  readonly selected?: boolean | undefined;
  readonly accessibilityHint?: string | undefined;
}

/** Ligne de liste de station, 56 pt minimum, entièrement tactile. */
export function StationRow({
  name,
  onPress,
  isHere = false,
  note,
  selected = false,
  accessibilityHint,
}: StationRowProps) {
  const theme = useTheme();
  const { colors, spacing } = theme;
  const extras = [isHere ? 'tu es ici' : null, note ?? null].filter((x): x is string => x !== null);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[name, ...extras].join(', ')}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: theme.touch.row,
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: spacing.sm,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.xs,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
        backgroundColor: pressed || selected ? colors.surfaceRaised : 'transparent',
      })}
    >
      <Text variant={selected ? 'bodyStrong' : 'body'} style={{ flexShrink: 1, flexGrow: 1 }}>
        {name}
      </Text>
      <View style={{ flexDirection: 'row', gap: spacing.xs }}>
        {isHere ? (
          <Text variant="bodyStrong" color="accentText">
            📍 ici
          </Text>
        ) : null}
        {note !== undefined ? <Text color="textMuted">{note}</Text> : null}
      </View>
    </Pressable>
  );
}
