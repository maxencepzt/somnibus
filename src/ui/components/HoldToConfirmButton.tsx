import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type AccessibilityActionEvent } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { confirmHaptic, lightHaptic } from '../feedback';
import { durations, useTheme } from '../theme';
import { Text } from './Text';

export interface HoldToConfirmButtonProps {
  readonly label: string;
  readonly onConfirm: () => void;
  /** Libellé affiché pendant l'appui. */
  readonly holdingLabel?: string | undefined;
  /** Consigne visible sous le libellé. */
  readonly instruction?: string | undefined;
  readonly durationMs?: number | undefined;
  readonly accessibilityHint?: string | undefined;
  readonly testID?: string | undefined;
}

/**
 * Action à confirmer par un appui maintenu (~1 s), avec remplissage animé : évite un arrêt par
 * erreur, téléphone dans la poche. Avec VoiceOver/TalkBack, le double-tap (« activate ») confirme
 * directement. Sans animation si « Réduire les animations » est actif (le libellé change quand même).
 */
export function HoldToConfirmButton({
  label,
  onConfirm,
  holdingLabel = 'Maintiens…',
  instruction = 'Maintenir 1 seconde',
  durationMs = durations.hold,
  accessibilityHint = 'Maintiens appuyé une seconde pour confirmer.',
  testID,
}: HoldToConfirmButtonProps) {
  const theme = useTheme();
  const { colors, reduceMotion } = theme;
  const progress = useSharedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [holding, setHolding] = useState(false);

  const clearTimer = useCallback(() => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  const confirm = useCallback(() => {
    clearTimer();
    cancelAnimation(progress);
    progress.set(0);
    setHolding(false);
    confirmHaptic();
    onConfirm();
  }, [clearTimer, onConfirm, progress]);

  const start = () => {
    clearTimer();
    setHolding(true);
    lightHaptic();
    if (!reduceMotion) {
      progress.set(
        withTiming(1, {
          duration: durationMs,
          easing: Easing.linear,
          reduceMotion: ReduceMotion.Never,
        }),
      );
    }
    timer.current = setTimeout(confirm, durationMs);
  };

  const release = () => {
    if (timer.current === null) return;
    clearTimer();
    setHolding(false);
    cancelAnimation(progress);
    progress.set(reduceMotion ? 0 : withTiming(0, { duration: theme.durations.fast }));
  };

  const onAccessibilityAction = (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === 'activate') confirm();
  };

  const fillStyle = useAnimatedStyle(() => ({ width: `${progress.get() * 100}%` }));

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityActions={[{ name: 'activate', label }]}
      onAccessibilityAction={onAccessibilityAction}
      onPressIn={start}
      onPressOut={release}
      style={[
        styles.base,
        {
          minHeight: theme.touch.primary,
          borderRadius: theme.radii.md,
          backgroundColor: colors.holdTrack,
          borderColor: colors.border,
        },
      ]}
    >
      <Animated.View
        testID={testID === undefined ? undefined : `${testID}-fill`}
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.holdFill }, fillStyle]}
      />
      <View
        style={[
          styles.labels,
          { paddingHorizontal: theme.spacing.lg, paddingVertical: theme.spacing.xs },
        ]}
      >
        <Text variant="button" color="onHold" align="center">
          {holding ? holdingLabel : label}
        </Text>
        <Text variant="caption" color="onHold" align="center">
          {instruction}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignSelf: 'stretch',
    overflow: 'hidden',
    justifyContent: 'center',
    borderWidth: 2,
  },
  labels: { alignItems: 'center' },
});
