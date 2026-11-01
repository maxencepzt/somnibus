import { act, renderHook } from '@testing-library/react-native';

import { useStationPickerPreview } from './usePickerPreview';
import {
  useAlarmSettingsPreview,
  useBenchPreview,
  useOnboardingPreview,
} from './useSettingsPreview';
import { useTripInProgressPreview } from './useTripPreview';
import { useTripSummaryPreview } from './useTripSummaryPreview';

describe('preview hooks', () => {
  afterEach(() => jest.useRealTimers());

  it('marks Nation as the nearest metro 1 station', async () => {
    const { result } = await renderHook(() => useStationPickerPreview(undefined));
    expect(result.current.line.shortName).toBe('1');
    expect(result.current.stations.find((s) => s.isHere)?.name).toBe('Nation');
  });

  it('computes wake stops in the direction of travel', async () => {
    const { result } = await renderHook(() => useTripSummaryPreview({}));
    expect(result.current.summary.wakeOptions.map((o) => o.stationName)).toEqual([
      'Esplanade de la Défense',
      'Pont de Neuilly',
      'Les Sablons',
    ]);
    const east = await renderHook(() =>
      useTripSummaryPreview({ destinationId: 'Château de Vincennes' }),
    );
    expect(east.result.current.summary.wakeOptions[0]?.stationName).toBe('Bérault');
    expect(east.result.current.summary.wakeOptions[2]?.available).toBe(true);
  });

  it('counts stops before the wake stop on the trip in progress', async () => {
    jest.useFakeTimers();
    const { result } = await renderHook(() => useTripInProgressPreview());
    expect(result.current.stopsBeforeWake).toBe(3);
    expect(result.current.undoVisible).toBe(true);
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    expect(result.current.undoVisible).toBe(false);
  });

  it('stops a settings preview after 3 s', async () => {
    jest.useFakeTimers();
    const { result } = await renderHook(() => useAlarmSettingsPreview());
    await act(async () => result.current.onPreview({ kind: 'sound', id: 'classicAlarm' }));
    expect(result.current.previewing).toEqual({ kind: 'sound', id: 'classicAlarm' });
    await act(async () => {
      jest.advanceTimersByTime(3000);
    });
    expect(result.current.previewing).toBeNull();
  });

  it('fires a bench test at the end of the countdown', async () => {
    jest.useFakeTimers();
    const onFire = jest.fn();
    const { result } = await renderHook(() => useBenchPreview(onFire));
    await act(async () => result.current.onChangeDelay(5));
    await act(async () => result.current.onRunTest('safetyNet'));
    expect(result.current.pending).toEqual({
      id: 'safetyNet',
      label: 'Alarme de secours',
      secondsLeft: 5,
    });
    for (let i = 0; i < 5; i += 1) {
      await act(async () => {
        jest.advanceTimersByTime(1000);
      });
    }
    expect(onFire).toHaveBeenCalledWith('safetyNet');
    expect(result.current.pending).toBeNull();
  });

  it('walks through onboarding, showing a refusal on the first step', async () => {
    const onDone = jest.fn();
    const { result } = await renderHook(() => useOnboardingPreview(onDone));
    expect(result.current.permission).toBe('location');
    await act(async () => result.current.onAllow());
    expect(result.current.status).toBe('denied');
    for (let i = 0; i < result.current.total; i += 1) {
      await act(async () => result.current.onContinue());
    }
    expect(onDone).toHaveBeenCalled();
  });
});
