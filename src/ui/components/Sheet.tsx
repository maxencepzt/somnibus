import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../theme';

export interface SheetProps {
  readonly visible: boolean;
  readonly children: ReactNode;
  /** Fermeture par le voile ou le bouton retour Android. Absent : la feuille ne se ferme que par ses boutons. */
  readonly onDismiss?: (() => void) | undefined;
  readonly testID?: string | undefined;
}

/**
 * Feuille montante, posée en bas (zone du pouce). Focus des lecteurs d'écran confiné à la feuille
 * (iOS : le geste « échappement » à deux doigts la ferme quand elle est fermable).
 * Glisse depuis le bas, ou apparaît sans animation si « Réduire les animations » est actif.
 */
export function Sheet({ visible, children, onDismiss, testID }: SheetProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { colors, spacing } = theme;

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType={theme.reduceMotion ? 'none' : 'slide'}
      onRequestClose={() => onDismiss?.()}
    >
      <View style={[styles.fill, { backgroundColor: colors.scrim }]}>
        <Pressable
          style={styles.fill}
          accessibilityRole="button"
          accessibilityLabel="Fermer"
          accessible={onDismiss !== undefined}
          importantForAccessibility={onDismiss !== undefined ? 'yes' : 'no-hide-descendants'}
          onPress={() => onDismiss?.()}
        />
        <View
          testID={testID}
          accessibilityViewIsModal
          onAccessibilityEscape={onDismiss}
          style={{
            maxHeight: '90%',
            backgroundColor: colors.surface,
            borderTopLeftRadius: theme.radii.lg,
            borderTopRightRadius: theme.radii.lg,
            borderTopWidth: 1,
            borderColor: colors.border,
            paddingBottom: Math.max(insets.bottom, spacing.md),
          }}
        >
          <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
