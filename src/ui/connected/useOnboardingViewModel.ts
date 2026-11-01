import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import type { DeviceInfo, PermissionKind } from '@/domain';
import { useServices } from '@/state';

import type { OnboardingScreenProps } from '../screens/OnboardingScreen';

export const IOS_STEPS: readonly PermissionKind[] = [
  'locationForeground',
  'locationAlways',
  'notifications',
  'alarms',
];

export const ANDROID_STEPS: readonly PermissionKind[] = [
  'locationForeground',
  'locationAlways',
  'notifications',
  'exactAlarm',
  'fullScreenIntent',
  'batteryOptimization',
];

export type OnboardingViewModel =
  | { readonly status: 'loading' }
  | { readonly status: 'done' }
  | { readonly status: 'step'; readonly props: OnboardingScreenProps };

/**
 * Onboarding branché : une étape par permission encore à accorder, explication puis demande
 * système, message de refus. `onDone` à la fin (ou tout de suite si tout est déjà accordé).
 */
export function useOnboardingViewModel(onDone: () => void): OnboardingViewModel {
  const { permissions, deviceInfo } = useServices();
  const [device, setDevice] = useState<DeviceInfo | null>(null);
  const [steps, setSteps] = useState<readonly PermissionKind[] | null>(null);
  const [index, setIndex] = useState(0);
  const [denied, setDenied] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const info = await deviceInfo.get();
      const all = info.platform === 'ios' ? IOS_STEPS : ANDROID_STEPS;
      const statuses = await Promise.all(all.map((kind) => permissions.status(kind)));
      if (!active) return;
      setDevice(info);
      setSteps(all.filter((_, i) => statuses[i] !== 'granted' && statuses[i] !== 'notApplicable'));
    })().catch(() => {
      if (active) setSteps([]);
    });
    return () => {
      active = false;
    };
  }, [deviceInfo, permissions]);

  const finished = steps !== null && index >= steps.length;
  useEffect(() => {
    if (finished) onDone();
  }, [finished, onDone]);

  /**
   * Étape suivante. « Toujours » n'a de sens qu'une fois la localisation accordée : son statut est
   * relu juste avant l'étape, qui est sautée sinon.
   */
  const next = useCallback(() => {
    setDenied(false);
    const advance = async (from: number): Promise<number> => {
      let target = from + 1;
      while (steps?.[target] === 'locationAlways') {
        const foreground = await permissions.status('locationForeground').catch(() => 'denied');
        if (foreground === 'granted') break;
        target += 1;
      }
      return target;
    };
    setBusy(true);
    advance(index)
      .then(setIndex)
      .finally(() => setBusy(false));
  }, [steps, index, permissions]);

  const kind = steps?.[index];

  // Retour des réglages système après un refus : si c'est accordé, on passe à la suite.
  useEffect(() => {
    if (!denied || kind === undefined) return undefined;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      permissions
        .status(kind)
        .then((status) => {
          if (status === 'granted' || status === 'notApplicable') next();
        })
        .catch(() => undefined);
    });
    return () => subscription.remove();
  }, [denied, kind, permissions, next]);

  if (steps === null || device === null) return { status: 'loading' };
  if (kind === undefined) return { status: 'done' };

  return {
    status: 'step',
    props: {
      permission: kind,
      step: index + 1,
      total: steps.length,
      status: denied ? 'denied' : 'notAsked',
      platform: device.platform,
      manufacturer: device.manufacturer,
      busy,
      onAllow: () => {
        setBusy(true);
        permissions
          .request(kind)
          .then((status) => {
            setBusy(false);
            if (status === 'denied') setDenied(true);
            else next();
          })
          .catch(() => {
            setBusy(false);
            setDenied(true);
          });
      },
      onLater: next,
      onOpenSettings: () => {
        permissions.openSettings(kind).catch(() => undefined);
      },
      onContinue: next,
    },
  };
}
