import { useEffect } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '../components/Text';
import { confirmHaptic } from '../feedback';
import { useTheme } from '../theme';

export interface AlarmScreenProps {
  /** « Descends à ». */
  readonly title: string;
  readonly stationName: string;
  /** « dans 1 arrêt ». */
  readonly detail: string;
  /** L'alarme n'a pas pu jouer : ce qui va sonner à la place (annoncé aussi). */
  readonly notice?: string | null | undefined;
  /** Coupe immédiatement son et vibration. */
  readonly onAcknowledge: () => void;
}

/**
 * Alarme (wireframe 8). Fond plein à très fort contraste, nom de station géant sur deux lignes au
 * plus, bouton sur toute la moitié basse, rien d'autre. Annonce vocale dès l'apparition.
 */
export function AlarmScreen({
  title,
  stationName,
  detail,
  notice,
  onAcknowledge,
}: AlarmScreenProps) {
  const theme = useTheme();
  const { colors, spacing } = theme;
  const hasNotice = notice !== undefined && notice !== null;
  const spoken = `${title} ${stationName}, ${detail}${hasNotice ? `. ${notice}` : ''}`;

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(spoken);
  }, [spoken]);

  return (
    <SafeAreaView
      style={[styles.fill, { backgroundColor: colors.alarmBg }]}
      edges={['top', 'left', 'right', 'bottom']}
    >
      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel={spoken}
        style={[
          styles.fill,
          { justifyContent: 'center', paddingHorizontal: spacing.lg, gap: spacing.sm },
        ]}
      >
        <Text variant="title" color="onAlarm" maxFontSizeMultiplier={1.5}>
          {title}
        </Text>
        <Text
          variant="alarm"
          color="onAlarm"
          numberOfLines={2}
          adjustsFontSizeToFit
          minimumFontScale={0.4}
          style={{ textTransform: 'uppercase' }}
        >
          {stationName}
        </Text>
        <Text variant="title" color="onAlarm" maxFontSizeMultiplier={1.5}>
          {detail}
        </Text>
        {hasNotice ? (
          <Text variant="bodyStrong" color="onAlarm">
            {notice}
          </Text>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Je suis réveillé"
        accessibilityHint="Coupe l'alarme et termine le trajet."
        onPress={() => {
          confirmHaptic();
          onAcknowledge();
        }}
        style={({ pressed }) => [
          styles.fill,
          {
            margin: spacing.md,
            borderRadius: theme.radii.lg,
            backgroundColor: colors.alarmButton,
            alignItems: 'center',
            justifyContent: 'center',
            padding: spacing.lg,
            opacity: pressed ? 0.85 : 1,
          },
        ]}
      >
        <Text
          variant="title"
          color="onAlarmButton"
          align="center"
          maxFontSizeMultiplier={1.6}
          style={{ fontSize: 34, lineHeight: 40 }}
        >
          Je suis réveillé
        </Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });

/** Fond d'alarme seul, le temps de quitter l'écran après le réveil (pas de flash). */
export function AlarmBackdrop() {
  const { colors } = useTheme();
  return (
    <View
      testID="alarm-backdrop"
      accessibilityLabel="Alarme terminée"
      style={[styles.fill, { backgroundColor: colors.alarmBg }]}
    />
  );
}
