import { Pressable, Text } from 'react-native';

import type { HoldToConfirmButtonProps } from '../components/HoldToConfirmButton';

/** Remplaçant sans Reanimated de HoldToConfirmButton, pour les tests de navigation. */
export function HoldToConfirmButton({ label, onConfirm }: HoldToConfirmButtonProps) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onConfirm}>
      <Text>{label}</Text>
    </Pressable>
  );
}
