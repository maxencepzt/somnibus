import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '../theme';
import { IconButton } from './IconButton';
import { Text } from './Text';

export interface ScreenProps {
  readonly children?: ReactNode | undefined;
  /** Titre de l'écran, annoncé comme en-tête. */
  readonly title?: string | undefined;
  /** Élément posé devant le titre (badge de ligne). */
  readonly titleAccessory?: ReactNode | undefined;
  /** Affiche le bouton « Retour » (‹) en haut à gauche. */
  readonly onBack?: (() => void) | undefined;
  /** Bouton en haut à droite (réglages). */
  readonly headerRight?: ReactNode | undefined;
  /** Action principale, épinglée en bas dans la zone du pouce. */
  readonly footer?: ReactNode | undefined;
  /** Contenu défilant (par défaut). À désactiver pour les écrans qui gèrent leur propre liste. */
  readonly scroll?: boolean | undefined;
  readonly contentStyle?: StyleProp<ViewStyle> | undefined;
  readonly testID?: string | undefined;
}

/**
 * Gabarit d'écran : zone sûre, en-tête optionnel, contenu qui défile quand le texte grossit,
 * action principale en bas.
 */
export function Screen({
  children,
  title,
  titleAccessory,
  onBack,
  headerRight,
  footer,
  scroll = true,
  contentStyle,
  testID,
}: ScreenProps) {
  const theme = useTheme();
  const { spacing, colors } = theme;
  const hasHeader =
    title !== undefined ||
    onBack !== undefined ||
    headerRight !== undefined ||
    titleAccessory !== undefined;

  const padded: ViewStyle = {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.lg,
    gap: spacing.md,
  };

  return (
    <SafeAreaView
      testID={testID}
      style={[styles.fill, { backgroundColor: colors.bg }]}
      edges={['top', 'left', 'right', 'bottom']}
    >
      {hasHeader ? (
        <View
          style={[
            styles.header,
            {
              paddingHorizontal: spacing.xs,
              paddingTop: spacing.xs,
              gap: spacing.xs,
              minHeight: theme.touch.min + spacing.xs,
            },
          ]}
        >
          {onBack !== undefined ? (
            <IconButton glyph="‹" accessibilityLabel="Retour" onPress={onBack} />
          ) : (
            <View style={{ width: spacing.xs }} />
          )}
          <View style={[styles.titleRow, { gap: spacing.sm }]}>
            {titleAccessory}
            {title !== undefined ? (
              <Text variant="title" accessibilityRole="header" style={styles.title}>
                {title}
              </Text>
            ) : null}
          </View>
          {headerRight}
        </View>
      ) : null}

      {scroll ? (
        <ScrollView
          style={styles.fill}
          contentContainerStyle={[padded, { paddingTop: spacing.sm }, contentStyle]}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.fill, padded, contentStyle]}>{children}</View>
      )}

      {footer !== undefined ? (
        <View
          style={{
            paddingHorizontal: spacing.md,
            paddingTop: spacing.sm,
            paddingBottom: spacing.md,
            gap: spacing.xs,
          }}
        >
          {footer}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center' },
  titleRow: { flex: 1, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  title: { flexShrink: 1 },
});
