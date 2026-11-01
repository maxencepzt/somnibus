import { useMemo, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { LineBadge, lineAccessibilityLabel, type LineBadgeLine } from '../components/LineBadge';
import { Screen } from '../components/Screen';
import { SectionTitle } from '../components/SectionTitle';
import { Text } from '../components/Text';
import { useTheme } from '../theme';
import { lineMatchRank } from './lineSearch';

export interface PickerLine extends LineBadgeLine {
  readonly id: string;
}

export interface LineGroup {
  /** « Métro », « RER », « Train · Tram ». */
  readonly title: string;
  readonly lines: readonly PickerLine[];
}

export interface LinePickerScreenProps {
  readonly recent: readonly PickerLine[];
  readonly groups: readonly LineGroup[];
  readonly onSelectLine: (lineId: string) => void;
  readonly onBack: () => void;
}

function LineGrid({
  lines,
  onSelect,
}: {
  readonly lines: readonly PickerLine[];
  readonly onSelect: (id: string) => void;
}) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
      {lines.map((line) => (
        <Pressable
          key={line.id}
          accessibilityRole="button"
          accessibilityLabel={lineAccessibilityLabel(line)}
          onPress={() => onSelect(line.id)}
          style={({ pressed }) => ({
            minWidth: theme.touch.row,
            minHeight: theme.touch.row,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: theme.radii.sm,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <LineBadge line={line} size="lg" decorative />
        </Pressable>
      ))}
    </View>
  );
}

/** Choix de la ligne (wireframe 2) : un appui sur un badge ; le clavier n'est pas ouvert d'office. */
export function LinePickerScreen({ recent, groups, onSelectLine, onBack }: LinePickerScreenProps) {
  const theme = useTheme();
  const { colors, spacing } = theme;
  const [query, setQuery] = useState('');
  const searching = query.trim() !== '';

  const results = useMemo(() => {
    if (!searching) return [];
    const ranked = new Map<string, { line: PickerLine; rank: number }>();
    for (const line of groups.flatMap((group) => group.lines)) {
      const rank = lineMatchRank(line, query);
      if (rank !== null && !ranked.has(line.id)) ranked.set(line.id, { line, rank });
    }
    return [...ranked.values()].sort((a, b) => a.rank - b.rank).map((r) => r.line);
  }, [groups, query, searching]);

  return (
    <Screen title="Quelle ligne ?" onBack={onBack}>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Rechercher (13, RER A…)"
        placeholderTextColor={colors.textMuted}
        accessibilityLabel="Rechercher une ligne"
        autoCorrect={false}
        autoCapitalize="none"
        clearButtonMode="while-editing"
        returnKeyType="search"
        style={{
          minHeight: theme.touch.min,
          paddingHorizontal: spacing.md,
          borderRadius: theme.radii.md,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          color: colors.text,
          fontSize: theme.typography.body.fontSize,
        }}
      />

      {searching ? (
        results.length > 0 ? (
          <View style={{ gap: spacing.sm }}>
            <SectionTitle>Résultats</SectionTitle>
            <LineGrid lines={results} onSelect={onSelectLine} />
          </View>
        ) : (
          <Text color="textMuted" accessibilityLiveRegion="polite">
            {`Aucune ligne pour « ${query.trim()} ».`}
          </Text>
        )
      ) : (
        <>
          {recent.length > 0 ? (
            <View style={{ gap: spacing.sm }}>
              <SectionTitle>Récentes</SectionTitle>
              <LineGrid lines={recent} onSelect={onSelectLine} />
            </View>
          ) : null}
          {groups.map((group) => (
            <View key={group.title} style={{ gap: spacing.sm }}>
              <SectionTitle>{group.title}</SectionTitle>
              <LineGrid lines={group.lines} onSelect={onSelectLine} />
            </View>
          ))}
        </>
      )}
    </Screen>
  );
}
