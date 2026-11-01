import { Pressable, View } from 'react-native';

import { useTheme } from '../theme';
import { Text } from './Text';

export interface PreviewRowProps {
  readonly label: string;
  readonly description?: string | undefined;
  readonly selected: boolean;
  readonly onSelect: () => void;
  /** Bouton ▶ séparé (48 pt) : joue un aperçu de 3 s. Absent : simple ligne de choix. */
  readonly onPreview?: (() => void) | undefined;
  /** Aperçu en cours : le bouton devient ■ et arrête l'aperçu. */
  readonly previewing?: boolean | undefined;
  /** Libellé lu du bouton ▶ (« Écouter Carillon doux »). */
  readonly previewAccessibilityLabel?: string | undefined;
}

/** Ligne de choix exclusif (bouton radio) avec bouton d'aperçu distinct, 56 pt minimum. */
export function PreviewRow({
  label,
  description,
  selected,
  onSelect,
  onPreview,
  previewing = false,
  previewAccessibilityLabel,
}: PreviewRowProps) {
  const theme = useTheme();
  const { colors, spacing } = theme;

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: theme.touch.row,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
      }}
    >
      <Pressable
        accessibilityRole="radio"
        accessibilityLabel={description !== undefined ? `${label}. ${description}` : label}
        accessibilityState={{ checked: selected }}
        onPress={onSelect}
        style={({ pressed }) => ({
          flex: 1,
          minHeight: theme.touch.row,
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
          paddingHorizontal: spacing.xs,
          paddingVertical: spacing.xs,
          backgroundColor: pressed ? colors.surfaceRaised : 'transparent',
          borderRadius: theme.radii.sm,
        })}
      >
        <View
          style={{
            width: 24,
            height: 24,
            borderRadius: 12,
            borderWidth: 2,
            borderColor: selected ? colors.accent : colors.border,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {selected ? (
            <View
              style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: colors.accent }}
            />
          ) : null}
        </View>
        <View style={{ flex: 1 }}>
          <Text variant={selected ? 'bodyStrong' : 'body'}>{label}</Text>
          {description !== undefined ? (
            <Text variant="caption" color="textMuted">
              {description}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {onPreview !== undefined ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            previewing ? "Arrêter l'aperçu" : (previewAccessibilityLabel ?? `Aperçu : ${label}`)
          }
          accessibilityHint={previewing ? undefined : 'Joue trois secondes.'}
          onPress={onPreview}
          style={({ pressed }) => ({
            width: theme.touch.min,
            height: theme.touch.min,
            marginLeft: spacing.xs,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: theme.touch.min / 2,
            borderWidth: 2,
            borderColor: colors.accent,
            backgroundColor: previewing || pressed ? colors.accent : 'transparent',
          })}
        >
          <Text
            variant="headline"
            color={previewing ? 'onAccent' : 'accentText'}
            maxFontSizeMultiplier={1.2}
          >
            {previewing ? '■' : '▶'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
