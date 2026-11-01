/**
 * Doublure minimale de react-native-reanimated pour Jest.
 *
 * La config Jest du projet n'utilise pas `react-native-reanimated/jest/resolver`, sans lequel le mock
 * officiel ne se charge pas (il importe les worklets natifs). Chaque test qui rend un composant animé
 * déclare donc :
 *
 *   jest.mock('react-native-reanimated', () => jest.requireActual('@/ui/testing/reanimatedMock'));
 *
 * Les animations s'appliquent instantanément ; la logique temporelle des composants (minuteries JS)
 * reste testable avec les faux minuteurs de Jest.
 */
import { useState } from 'react';
import { View } from 'react-native';

const Animated = { View };
export default Animated;

interface MockSharedValue<T> {
  value: T;
  get(): T;
  set(next: T): void;
}

export function useSharedValue<T>(initial: T): MockSharedValue<T> {
  const [shared] = useState<MockSharedValue<T>>(() => ({
    value: initial,
    get() {
      return this.value;
    },
    set(next: T) {
      this.value = next;
    },
  }));
  return shared;
}

export function useAnimatedStyle<T>(updater: () => T): T {
  return updater();
}

export function withTiming<T>(
  toValue: T,
  _config?: unknown,
  callback?: (finished: boolean) => void,
): T {
  callback?.(true);
  return toValue;
}

export function cancelAnimation(): void {}

export function useReducedMotion(): boolean {
  return false;
}

export const Easing = {
  linear: (t: number) => t,
  out: (f: (t: number) => number) => f,
  cubic: (t: number) => t * t * t,
};

export const ReduceMotion = { System: 'system', Always: 'always', Never: 'never' } as const;
