import { act, renderHook, waitFor } from '@testing-library/react-native';

import type { Services } from '@/bootstrap';

import {
  createTestRig,
  METRO_1,
  NEAR_NATION,
  rigWrapper,
  STATIONS,
  type TestRig,
} from '../testing/services';
import { useAboutViewModel } from './useAboutViewModel';
import { useAlarmSettingsViewModel } from './useAlarmSettingsViewModel';
import { UNAVAILABLE_MESSAGE, useBenchViewModel } from './useBenchViewModel';
import { useJournalViewModel } from './useJournalViewModel';
import { IOS_STEPS, useOnboardingViewModel } from './useOnboardingViewModel';
import { useLinePickerViewModel, useStationPickerViewModel } from './usePickers';

describe('pickers, connected', () => {
  let rig: TestRig;
  afterEach(() => rig.dispose());

  it('groups network lines by mode, recent lines from favorites', async () => {
    rig = await createTestRig();
    rig.services.favorites.save({
      id: 'f',
      lineId: METRO_1,
      originId: STATIONS.nation,
      destinationId: STATIONS.laDefense,
      wakeStopsBefore: 1,
      createdAt: 0,
      lastUsedAt: null,
      order: 0,
    });
    const { result } = await renderHook(() => useLinePickerViewModel(), {
      wrapper: rigWrapper(rig),
    });
    expect(result.current.groups.map((g) => g.title)).toEqual(['Métro', 'RER']);
    expect(result.current.recent.map((l) => l.shortName)).toEqual(['1']);
  });

  it('lists stations in line order and marks the nearest one « ici »', async () => {
    rig = await createTestRig({ position: NEAR_NATION });
    const { result } = await renderHook(() => useStationPickerViewModel(METRO_1), {
      wrapper: rigWrapper(rig),
    });
    expect(result.current?.stations[0]?.name).toBe('La Défense');
    await waitFor(() =>
      expect(result.current?.stations.find((s) => s.isHere)?.name).toBe('Nation'),
    );
  });

  it('marks nothing « ici » without a position, and rejects unknown lines', async () => {
    rig = await createTestRig({ position: null });
    const { result } = await renderHook(() => useStationPickerViewModel(METRO_1), {
      wrapper: rigWrapper(rig),
    });
    await act(async () => undefined);
    expect(result.current?.stations.some((s) => s.isHere)).toBe(false);
    const unknown = await renderHook(() => useStationPickerViewModel('nope'), {
      wrapper: rigWrapper(rig),
    });
    expect(unknown.result.current).toBeNull();
  });
});

describe('onboarding, connected', () => {
  let rig: TestRig;
  afterEach(() => rig.dispose());

  it('walks the iOS permissions in order, requesting each after its explanation', async () => {
    rig = await createTestRig({ grant: [] });
    const onDone = jest.fn();
    const { result } = await renderHook(() => useOnboardingViewModel(onDone), {
      wrapper: rigWrapper(rig),
    });
    await waitFor(() => expect(result.current.status).toBe('step'));
    const seen: string[] = [];
    for (let i = 0; i < IOS_STEPS.length; i += 1) {
      const vm = result.current;
      if (vm.status !== 'step') throw new Error('étape attendue');
      seen.push(vm.props.permission);
      expect(vm.props.total).toBe(4);
      await act(async () => vm.props.onAllow());
    }
    expect(seen).toEqual(IOS_STEPS);
    expect(rig.permissions.statuses.get('locationAlways')).toBe('granted');
    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });

  it('shows the refusal message, then skips « Always » while location is refused', async () => {
    rig = await createTestRig({ grant: [] });
    rig.permissions.answer = 'denied';
    const { result } = await renderHook(() => useOnboardingViewModel(jest.fn()), {
      wrapper: rigWrapper(rig),
    });
    await waitFor(() => expect(result.current.status).toBe('step'));
    const first = result.current;
    if (first.status !== 'step') throw new Error('étape attendue');
    await act(async () => first.props.onAllow());
    const denied = result.current;
    if (denied.status !== 'step') throw new Error('étape attendue');
    expect(denied.props.status).toBe('denied');
    await act(async () => denied.props.onOpenSettings());
    expect(rig.permissions.settingsOpened).toEqual(['locationForeground']);
    await act(async () => denied.props.onContinue());
    await waitFor(() => {
      const next = result.current;
      expect(next.status === 'step' && next.props.permission).toBe('notifications');
    });
  });

  it('asks for « Always » right after location is granted', async () => {
    rig = await createTestRig({ grant: [] });
    const { result } = await renderHook(() => useOnboardingViewModel(jest.fn()), {
      wrapper: rigWrapper(rig),
    });
    await waitFor(() => expect(result.current.status).toBe('step'));
    const first = result.current;
    if (first.status !== 'step') throw new Error('étape attendue');
    await act(async () => first.props.onAllow());
    await waitFor(() => {
      const next = result.current;
      expect(next.status === 'step' && next.props.permission).toBe('locationAlways');
    });
  });

  it('uses the Android steps and manufacturer, skipping granted permissions', async () => {
    rig = await createTestRig({ grant: ['locationForeground', 'locationAlways', 'notifications'] });
    rig.deviceInfo.info = { platform: 'android', osVersion: '16', manufacturer: 'samsung' };
    const { result } = await renderHook(() => useOnboardingViewModel(jest.fn()), {
      wrapper: rigWrapper(rig),
    });
    await waitFor(() => expect(result.current.status).toBe('step'));
    const vm = result.current;
    if (vm.status !== 'step') throw new Error('étape attendue');
    expect(vm.props.permission).toBe('exactAlarm');
    expect(vm.props.total).toBe(3);
    expect(vm.props.manufacturer).toBe('samsung');
  });

  it('finishes at once when everything is granted', async () => {
    rig = await createTestRig();
    const onDone = jest.fn();
    await renderHook(() => useOnboardingViewModel(onDone), { wrapper: rigWrapper(rig) });
    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });
});

describe('alarm settings, connected', () => {
  let rig: TestRig;
  afterEach(() => rig.dispose());

  it('persists choices and plays 3 s previews', async () => {
    rig = await createTestRig();
    const { result } = await renderHook(() => useAlarmSettingsViewModel(), {
      wrapper: rigWrapper(rig),
    });
    expect(result.current.vibrationPatterns.map((p) => p.label)).toContain('Crescendo');
    expect(result.current.sounds.map((s) => s.id)).toEqual([
      'gentleChime',
      'classicAlarm',
      'risingTone',
    ]);
    await act(async () => result.current.onSelectSound('risingTone'));
    expect(rig.services.settings.loadAlarmSettings().soundId).toBe('risingTone');
    await act(async () => result.current.onPreview({ kind: 'vibration', id: 'heartbeat' }));
    expect(result.current.previewing).toEqual({ kind: 'vibration', id: 'heartbeat' });
    expect(rig.player.previews[0]).toMatchObject({
      durationMs: 3000,
      vibration: { pattern: { id: 'heartbeat' } },
    });
    await act(async () => result.current.onChangeEscalation(false));
    expect(rig.services.settings.loadAlarmSettings().escalationDelaySeconds).toBe(0);
  });

  it('hides the safety-net test without the native module', async () => {
    rig = await createTestRig();
    const { result } = await renderHook(() => useAlarmSettingsViewModel(), {
      wrapper: rigWrapper(rig),
    });
    expect(result.current.onTestSafetyNet).toBeUndefined();
  });
});

function fakeNative() {
  return {
    getAvailableVibrationDrivers: jest.fn(async () => ['coreHaptics', 'systemSound']),
    runBenchTest: jest.fn(async (_test: unknown) => undefined),
    stopBenchTest: jest.fn(async () => undefined),
    scheduleSafetyNet: jest.fn(async () => undefined),
    cancelSafetyNet: jest.fn(async () => undefined),
  };
}

function withNative(rig: TestRig, native: ReturnType<typeof fakeNative>): TestRig {
  const services = { ...rig.services, native } as unknown as Services;
  return { ...rig, services };
}

describe('bench, connected', () => {
  let rig: TestRig;
  afterEach(() => rig.dispose());

  it('explains that native tests need the development build, but keeps the simulation', async () => {
    rig = await createTestRig();
    const { result } = await renderHook(() => useBenchViewModel(), { wrapper: rigWrapper(rig) });
    expect(result.current.unavailableMessage).toBe(UNAVAILABLE_MESSAGE);
    expect(result.current.tests).toEqual([]);
    await act(async () => result.current.onChangeSimulatedTrip(true));
    expect(rig.services.tracking.currentSource).toBe('simulated');
    expect(result.current.simulatedTrip).toBe(true);
  });

  it('lists native drivers and runs a test after the chosen delay', async () => {
    rig = await createTestRig();
    const native = fakeNative();
    const connected = withNative(rig, native);
    const { result } = await renderHook(() => useBenchViewModel(), {
      wrapper: rigWrapper(connected),
    });
    await waitFor(() =>
      expect(result.current.tests.map((t) => t.label)).toEqual([
        'Vibration · Core Haptics',
        'Vibration · son système',
        'Son · écouteurs',
        'Alarme de secours',
        'Programme complet + escalade',
      ]),
    );
    await act(async () => result.current.onChangeDelay(5));
    await act(async () => result.current.onRunTest('vibration:systemSound'));
    expect(native.runBenchTest).toHaveBeenCalledWith(
      expect.objectContaining({ delayMs: 5000, durationMs: 20000, driver: 'systemSound' }),
    );
    const program = native.runBenchTest.mock.calls[0]?.[0] as unknown as {
      program: { steps: { sound: unknown }[] };
    };
    expect(program.program.steps[0]?.sound).toBeNull();
    expect(result.current.pending).toEqual({
      label: 'Vibration · son système',
      secondsLeft: 5,
      running: false,
    });
    await act(async () => result.current.onCancelPending());
    expect(native.stopBenchTest).toHaveBeenCalled();
    expect(result.current.pending).toBeNull();
  });

  it('schedules the safety net for its test', async () => {
    rig = await createTestRig();
    const native = fakeNative();
    const { result } = await renderHook(() => useBenchViewModel(), {
      wrapper: rigWrapper(withNative(rig, native)),
    });
    await act(async () => result.current.onRunTest('safetyNet'));
    expect(native.scheduleSafetyNet).toHaveBeenCalledWith(
      rig.clock.now() + 10_000,
      'Test Somnibus',
      'Alarme de secours',
    );
  });

  it('tests the safety net from the alarm settings when native is present', async () => {
    rig = await createTestRig();
    const native = fakeNative();
    const { result } = await renderHook(() => useAlarmSettingsViewModel(), {
      wrapper: rigWrapper(withNative(rig, native)),
    });
    await act(async () => result.current.onTestSafetyNet?.());
    expect(native.scheduleSafetyNet).toHaveBeenCalledWith(
      rig.clock.now() + 10_000,
      'Test Somnibus',
      'Alarme de secours',
    );
    expect(result.current.safetyNetNote).toMatch(/^Programmée/);
  });
});

describe('journal and about, connected', () => {
  let rig: TestRig;
  afterEach(() => rig.dispose());

  it('lists trips and shares one as JSON', async () => {
    rig = await createTestRig();
    await rig.services.trip.start(
      {
        lineId: METRO_1,
        destinationId: STATIONS.laDefense,
        origin: { kind: 'station', stationId: STATIONS.nation },
        wakeStopsBefore: 1,
      },
      rig.services.settings.loadAlarmSettings(),
    );
    await rig.services.trip.cancel();
    const share = jest.fn(async (_id: string, _json: string) => undefined);
    const { result } = await renderHook(() => useJournalViewModel(share), {
      wrapper: rigWrapper(rig),
    });
    const [trip] = result.current.trips;
    expect(trip?.summary).toMatch(/^1 Nation → La Défense/);
    expect(trip?.detail).toMatch(/annulé$/);
    await act(async () => result.current.onExport(trip?.id ?? ''));
    expect(share).toHaveBeenCalledWith(trip?.id, expect.stringContaining('"tripStarted"'));
  });

  it('reports a failed export', async () => {
    rig = await createTestRig();
    const share = jest.fn(async (_id: string, _json: string): Promise<void> => {
      throw new Error('partage indisponible');
    });
    const { result } = await renderHook(() => useJournalViewModel(share), {
      wrapper: rigWrapper(rig),
    });
    await act(async () => result.current.onExport('x'));
    expect(result.current.error).toBe('Export impossible : partage indisponible');
  });

  it('shows the network attribution', async () => {
    rig = await createTestRig();
    const { result } = await renderHook(() => useAboutViewModel(), { wrapper: rigWrapper(rig) });
    expect(result.current.dataSource.attribution).toMatch(/Île-de-France Mobilités/);
    expect(result.current.dataSource.licenseUrl).toMatch(/^https:/);
  });
});
