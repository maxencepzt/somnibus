import { useCallback, useEffect, useState } from 'react';

import { toNativeProgram } from '@/adapters/native';
import {
  buildAlarmProgram,
  type AlarmContext,
  type AlarmSettings,
  type AudioRoute,
} from '@/domain';
import { useAlarmSettings, useServices } from '@/state';

import type { BenchDelay, BenchPending, BenchScreenProps, BenchTest } from '../screens/BenchScreen';

/** Durée maximale d'un test avant arrêt automatique côté natif. */
export const BENCH_TEST_DURATION_MS = 20_000;

const DRIVER_LABELS: Readonly<Record<string, string>> = {
  auto: 'Vibration · choix automatique',
  coreHaptics: 'Vibration · Core Haptics',
  systemSound: 'Vibration · son système',
  notification: 'Vibration · notifications',
  alarmKit: 'Vibration · AlarmKit muet',
  androidVibrator: 'Vibration · Android',
};

const CONTEXT: AlarmContext = { destinationName: 'La Défense', stopsToDestination: 1 };
const NO_HEADPHONES: AudioRoute = { headphones: false, kind: 'none' };
const WIRED: AudioRoute = { headphones: true, kind: 'wired' };

interface Running {
  readonly id: string;
  readonly label: string;
  readonly startsAt: number;
  readonly endsAt: number;
}

export const UNAVAILABLE_MESSAGE =
  'Les tests de vibration et d’alarme passent par le module natif de Somnibus, absent de cette version (Expo Go ou tests). Installe le development build pour les lancer.';

/** Banc d'essai branché sur le module natif (s'il est là), le traceur simulé et le journal. */
export function useBenchViewModel(): Omit<BenchScreenProps, 'onOpenJournal' | 'onBack'> {
  const { native, tracking, audio, clock } = useServices();
  const [settings] = useAlarmSettings();
  const [drivers, setDrivers] = useState<readonly string[]>([]);
  const [delaySeconds, setDelaySeconds] = useState<BenchDelay>(10);
  const [running, setRunning] = useState<Running | null>(null);
  const [now, setNow] = useState(() => clock.now());
  const [error, setError] = useState<string | null>(null);
  const [simulated, setSimulated] = useState(tracking.currentSource === 'simulated');

  useEffect(() => {
    if (native === null) return undefined;
    let active = true;
    native
      .getAvailableVibrationDrivers()
      .then((list) => {
        if (active) setDrivers(list);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [native]);

  useEffect(() => {
    if (running === null) return undefined;
    const interval = setInterval(() => {
      const t = clock.now();
      setNow(t);
      if (t >= running.endsAt) setRunning(null);
    }, 1000);
    return () => clearInterval(interval);
  }, [running, clock]);

  const tests: BenchTest[] = [
    ...drivers.map((driver) => ({
      id: `vibration:${driver}`,
      label: DRIVER_LABELS[driver] ?? `Vibration · ${driver}`,
    })),
    { id: 'headphonesSound', label: 'Son · écouteurs' },
    { id: 'safetyNet', label: 'Alarme de secours' },
    { id: 'fullProgram', label: 'Programme complet + escalade' },
  ];

  const runTest = useCallback(
    async (id: string) => {
      if (native === null) return;
      const label = tests.find((t) => t.id === id)?.label ?? id;
      const delayMs = delaySeconds * 1000;
      const start = clock.now();
      setError(null);
      try {
        if (running !== null) await native.stopBenchTest();
        if (id === 'safetyNet') {
          await native.scheduleSafetyNet(start + delayMs, 'Test Somnibus', 'Alarme de secours');
          setRunning({ id, label, startsAt: start + delayMs, endsAt: start + delayMs });
        } else {
          const [driver, variant, route]: [string, AlarmSettings, AudioRoute] = id.startsWith(
            'vibration:',
          )
            ? [id.slice('vibration:'.length), { ...settings, output: 'vibration' }, NO_HEADPHONES]
            : id === 'headphonesSound'
              ? ['auto', { ...settings, output: 'sound', headphonesOnly: true }, WIRED]
              : ['auto', settings, await audio.current()];
          await native.runBenchTest({
            delayMs,
            durationMs: BENCH_TEST_DURATION_MS,
            driver: driver as Parameters<typeof native.runBenchTest>[0]['driver'],
            program: toNativeProgram(buildAlarmProgram(variant, route, CONTEXT)),
          });
          setRunning({
            id,
            label,
            startsAt: start + delayMs,
            endsAt: start + delayMs + BENCH_TEST_DURATION_MS,
          });
        }
        setNow(clock.now());
      } catch (e: unknown) {
        setError(`Échec du test : ${e instanceof Error ? e.message : String(e)}`);
      }
    },
    // tests est recalculé à chaque rendu à partir de drivers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [native, delaySeconds, clock, running, settings, audio, drivers],
  );

  const cancel = () => {
    if (native === null || running === null) return;
    const stop = running.id === 'safetyNet' ? native.cancelSafetyNet() : native.stopBenchTest();
    stop.catch(() => undefined);
    setRunning(null);
  };

  const pending: BenchPending | null =
    running === null
      ? null
      : {
          label: running.label,
          secondsLeft: Math.max(0, Math.ceil((running.startsAt - now) / 1000)),
          running: now >= running.startsAt,
        };

  return {
    tests: native === null ? [] : tests,
    unavailableMessage: native === null ? UNAVAILABLE_MESSAGE : null,
    delaySeconds,
    pending,
    error,
    simulatedTrip: simulated,
    onChangeSimulatedTrip: (enabled) => {
      tracking.use(enabled ? 'simulated' : 'device');
      setSimulated(enabled);
    },
    onChangeDelay: setDelaySeconds,
    onRunTest: (id) => void runTest(id),
    onCancelPending: cancel,
  };
}
