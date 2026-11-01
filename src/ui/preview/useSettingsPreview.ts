import Constants from 'expo-constants';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import type { AlarmSettings } from '@/domain/alarm/types';

import type { AboutScreenProps } from '../screens/AboutScreen';
import type { AlarmPreviewTarget, AlarmSettingsScreenProps } from '../screens/AlarmSettingsScreen';
import type { BenchDelay, BenchScreenProps } from '../screens/BenchScreen';
import type { OnboardingPermission, OnboardingScreenProps } from '../screens/OnboardingScreen';

const PREVIEW_MS = 3000;

/** Aperçu des réglages d'alarme, avec état local et aperçus de 3 s simulés. */
export function useAlarmSettingsPreview(): Omit<
  AlarmSettingsScreenProps,
  'onTestSafetyNet' | 'onBack'
> {
  const [settings, setSettings] = useState<AlarmSettings>({
    output: 'soundAndVibration',
    headphonesOnly: true,
    vibrationPatternId: 'crescendo',
    soundId: 'gentleChime',
    escalationDelaySeconds: 30,
  });
  const [previewing, setPreviewing] = useState<AlarmPreviewTarget | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );

  const update = (patch: Partial<AlarmSettings>) => setSettings((s) => ({ ...s, ...patch }));

  return {
    settings,
    vibrationPatterns: [
      { id: 'shortPulses', label: 'Impulsions courtes' },
      { id: 'longPulses', label: 'Impulsions longues' },
      { id: 'crescendo', label: 'Crescendo' },
      { id: 'heartbeat', label: 'Battement' },
    ],
    sounds: [
      { id: 'gentleChime', label: 'Carillon doux' },
      { id: 'classicAlarm', label: 'Réveil classique' },
      { id: 'risingTone', label: 'Tonalité montante' },
    ],
    previewing,
    safetyNetNote:
      Platform.OS === 'ios'
        ? 'Sonne dans 10 s. Vérifie le volume « Alarmes et minuteurs » dans Réglages › Sons.'
        : 'Sonne dans 10 s, comme une alarme du réveil.',
    onChangeOutput: (output) => update({ output }),
    onChangeHeadphonesOnly: (headphonesOnly) => update({ headphonesOnly }),
    onSelectVibration: (vibrationPatternId) => update({ vibrationPatternId }),
    onSelectSound: (soundId) => update({ soundId }),
    onChangeEscalation: (enabled) => update({ escalationDelaySeconds: enabled ? 30 : 0 }),
    onPreview: (target) => {
      if (timer.current !== null) clearTimeout(timer.current);
      setPreviewing(target);
      timer.current = setTimeout(() => setPreviewing(null), PREVIEW_MS);
    },
    onStopPreview: () => {
      if (timer.current !== null) clearTimeout(timer.current);
      setPreviewing(null);
    },
  };
}

/** Aperçu du banc d'essai, avec compte à rebours simulé. `onFire` est appelé à zéro. */
export function useBenchPreview(
  onFire: (testId: string) => void,
): Omit<BenchScreenProps, 'onOpenSimulatedTrip' | 'onOpenJournal' | 'onBack'> {
  const tests = [
    { id: 'coreHaptics', label: 'Vibration · Core Haptics' },
    { id: 'systemSound', label: 'Vibration · son système' },
    { id: 'notifications', label: 'Vibration · notifications' },
    { id: 'alarmKitSilent', label: 'Vibration · AlarmKit muet' },
    { id: 'headphonesSound', label: 'Son · écouteurs' },
    { id: 'safetyNet', label: 'Alarme de secours' },
    { id: 'fullProgram', label: 'Programme complet + escalade' },
  ];
  const [delaySeconds, setDelaySeconds] = useState<BenchDelay>(10);
  const [pending, setPending] = useState<{ id: string; label: string; secondsLeft: number } | null>(
    null,
  );
  const onFireRef = useRef(onFire);
  useEffect(() => {
    onFireRef.current = onFire;
  }, [onFire]);

  useEffect(() => {
    if (pending === null) return;
    const timer = setTimeout(() => {
      if (pending.secondsLeft <= 1) {
        setPending(null);
        onFireRef.current(pending.id);
      } else {
        setPending({ ...pending, secondsLeft: pending.secondsLeft - 1 });
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [pending]);

  return {
    tests,
    delaySeconds,
    pending,
    onChangeDelay: setDelaySeconds,
    onRunTest: (id) => {
      const test = tests.find((t) => t.id === id);
      if (test) setPending({ id, label: test.label, secondsLeft: delaySeconds });
    },
    onCancelPending: () => setPending(null),
  };
}

/** Aperçu de l'onboarding : 3 étapes sur iOS, 4 sur Android (batterie). */
export function useOnboardingPreview(onDone: () => void): OnboardingScreenProps {
  const platform = Platform.OS === 'ios' ? 'ios' : 'android';
  const steps: OnboardingPermission[] =
    platform === 'ios'
      ? ['location', 'notifications', 'alarms']
      : ['location', 'notifications', 'alarms', 'battery'];
  const [index, setIndex] = useState(0);
  const [denied, setDenied] = useState(false);

  const next = () => {
    setDenied(false);
    if (index + 1 >= steps.length) onDone();
    else setIndex(index + 1);
  };

  return {
    permission: steps[index] ?? 'location',
    step: index + 1,
    total: steps.length,
    status: denied ? 'denied' : 'notAsked',
    platform,
    manufacturer: 'samsung',
    // Aperçu : la première demande est « refusée » pour montrer le message après refus.
    onAllow: () => (index === 0 ? setDenied(true) : next()),
    onLater: next,
    onOpenSettings: next,
    onContinue: next,
  };
}

/** Aperçu de « À propos ». L'attribution réelle viendra de `TransitNetwork.source`. */
export function useAboutPreview(): Pick<AboutScreenProps, 'appVersion' | 'dataSource'> {
  return {
    appVersion: Constants.expoConfig?.version ?? '0.0.0',
    dataSource: {
      attribution: 'Données : Île-de-France Mobilités, horaires prévus (GTFS).',
      license: 'ODbL',
      licenseUrl: 'https://opendatacommons.org/licenses/odbl/',
      url: 'https://data.iledefrance-mobilites.fr/',
    },
  };
}

/** Résumé du réglage d'alarme pour le menu des réglages. */
export function useSettingsPreview(): { alarmSummary: string } {
  return { alarmSummary: 'Son + vibration, écouteurs seulement' };
}
