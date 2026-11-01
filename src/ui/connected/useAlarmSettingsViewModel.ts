import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { VIBRATION_PATTERNS, type SoundId, type VibrationPatternId } from '@/domain';
import { useAlarmSettings, useServices } from '@/state';

import type { AlarmPreviewTarget, AlarmSettingsScreenProps } from '../screens/AlarmSettingsScreen';
import { SOUND_LABELS, VIBRATION_LABELS } from './format';

export const PREVIEW_MS = 3_000;
export const SAFETY_NET_TEST_DELAY_MS = 10_000;

const SOUND_IDS: readonly SoundId[] = ['gentleChime', 'classicAlarm', 'risingTone'];

const defaultNote = (platform: string) =>
  platform === 'ios'
    ? 'Sonne dans 10 s. Sur iOS 27, vérifie le volume « Alarmes et minuteurs » dans Réglages › Sons et vibrations : l’app ne peut ni le lire ni le régler.'
    : 'Sonne dans 10 s, comme une alarme du réveil.';

/** Réglages de l'alarme branchés : persistance, aperçus de 3 s, test de l'alarme de secours. */
export function useAlarmSettingsViewModel(): Omit<AlarmSettingsScreenProps, 'onBack'> {
  const { player, native, clock } = useServices();
  const [settings, save] = useAlarmSettings();
  const [previewing, setPreviewing] = useState<AlarmPreviewTarget | null>(null);
  const [note, setNote] = useState(() => defaultNote(Platform.OS));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };

  useEffect(
    () => () => {
      clearTimer();
      player.stopPreview().catch(() => undefined);
    },
    [player],
  );

  const stopPreview = useCallback(() => {
    clearTimer();
    setPreviewing(null);
    player.stopPreview().catch(() => undefined);
  }, [player]);

  const preview = (target: AlarmPreviewTarget) => {
    clearTimer();
    setPreviewing(target);
    const request =
      target.kind === 'vibration'
        ? {
            vibration: { pattern: VIBRATION_PATTERNS[target.id], intensity: 1 },
            durationMs: PREVIEW_MS,
          }
        : {
            sound: {
              soundId: target.id,
              volume: 0.8,
              route: settings.headphonesOnly ? ('headphones' as const) : ('any' as const),
            },
            durationMs: PREVIEW_MS,
          };
    player.preview(request).catch(() => setPreviewing(null));
    timer.current = setTimeout(() => setPreviewing(null), PREVIEW_MS);
  };

  return {
    settings,
    vibrationPatterns: (Object.keys(VIBRATION_PATTERNS) as VibrationPatternId[]).map((id) => ({
      id,
      label: VIBRATION_LABELS[id],
    })),
    sounds: SOUND_IDS.map((id) => ({ id, label: SOUND_LABELS[id] })),
    previewing,
    safetyNetNote: note,
    onChangeOutput: (output) => save({ ...settings, output }),
    onChangeHeadphonesOnly: (headphonesOnly) => save({ ...settings, headphonesOnly }),
    onSelectVibration: (vibrationPatternId) => save({ ...settings, vibrationPatternId }),
    onSelectSound: (soundId) => save({ ...settings, soundId }),
    onChangeEscalation: (enabled) =>
      save({ ...settings, escalationDelaySeconds: enabled ? 30 : 0 }),
    onPreview: preview,
    onStopPreview: stopPreview,
    onTestSafetyNet:
      native === null
        ? undefined
        : () => {
            native
              .scheduleSafetyNet(
                clock.now() + SAFETY_NET_TEST_DELAY_MS,
                'Test Somnibus',
                'Alarme de secours',
              )
              .then(() => setNote(`Programmée. ${defaultNote(Platform.OS)}`))
              .catch((error: unknown) =>
                setNote(
                  `Impossible de programmer l’alarme : ${error instanceof Error ? error.message : String(error)}`,
                ),
              );
          },
  };
}
