import { act, renderHook, screen, userEvent, waitFor } from '@testing-library/react-native';

import { AlarmScreen } from '../screens/AlarmScreen';
import { PreflightSheet } from '../screens/PreflightSheet';
import { TripSummaryScreen } from '../screens/TripSummaryScreen';
import {
  createTestRig,
  METRO_1,
  NEAR_NATION,
  renderWithRig,
  rigWrapper,
  STATIONS,
  type TestRig,
} from '../testing/services';
import { useAlarmViewModel, useTripInProgressViewModel } from './useActiveTripViewModels';
import { useTripNavigation, type TripNavigation } from './useTripNavigation';
import { useTripSummaryViewModel } from './useTripSummaryViewModel';

function SummaryHarness(props: { originId?: string }) {
  const vm = useTripSummaryViewModel(
    { lineId: METRO_1, destinationId: STATIONS.laDefense, originId: props.originId },
    { onOpenAlarmSettings: jest.fn() },
  );
  if (vm.status !== 'ready') return null;
  return (
    <>
      <TripSummaryScreen
        {...vm.summary}
        notice={vm.launcher.message}
        onEditOrigin={jest.fn()}
        onEditAlarm={jest.fn()}
        onBack={jest.fn()}
      />
      <PreflightSheet {...vm.launcher.sheet} />
    </>
  );
}

function AlarmHarness() {
  const vm = useAlarmViewModel();
  return vm.status === 'alarming' ? <AlarmScreen {...vm.props} /> : null;
}

async function startTrip(rig: TestRig) {
  const outcome = await rig.services.trip.start(
    {
      lineId: METRO_1,
      destinationId: STATIONS.laDefense,
      origin: { kind: 'station', stationId: STATIONS.nation },
      wakeStopsBefore: 1,
    },
    rig.services.settings.loadAlarmSettings(),
  );
  expect(outcome.kind).toBe('started');
}

describe('trip summary, connected', () => {
  let rig: TestRig;
  afterEach(() => rig.dispose());

  it('deduces the origin from the position and computes 1/2/3 stops with planTrip', async () => {
    rig = await createTestRig({ position: NEAR_NATION });
    await renderWithRig(<SummaryHarness />, rig);
    expect(await screen.findByText('Départ : Nation (position)')).toBeOnTheScreen();
    expect(screen.getByLabelText('Réveil à Esplanade de la Défense')).toBeOnTheScreen();
    expect(
      screen.getByRole('radio', { name: '2 arrêts avant, à Pont de Neuilly' }),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: /^Alarme : son \+ vibration, écouteurs seulement/ }),
    ).toBeOnTheScreen();
  });

  it('asks for the departure when the position is unknown', async () => {
    rig = await createTestRig({ position: null });
    await renderWithRig(<SummaryHarness />, rig);
    expect(await screen.findByRole('alert')).toHaveTextContent(/choisis ta station de départ/);
    expect(screen.getByRole('button', { name: 'Me réveiller' })).toBeDisabled();
  });

  it('starts the trip and saves the favorite with the first station of the plan', async () => {
    rig = await createTestRig();
    await renderWithRig(<SummaryHarness originId={STATIONS.gareDeLyon} />, rig);
    const user = userEvent.setup();
    await user.press(screen.getByRole('radio', { name: /^3 arrêts avant/ }));
    await user.press(screen.getByRole('button', { name: 'Me réveiller' }));
    await waitFor(() => expect(rig.services.trip.getState().phase).toBe('riding'));
    expect(rig.services.favorites.list()).toEqual([
      expect.objectContaining({
        lineId: METRO_1,
        originId: STATIONS.gareDeLyon,
        destinationId: STATIONS.laDefense,
        wakeStopsBefore: 3,
      }),
    ]);
  });

  it('stays on the summary with a clear message when tracking cannot start', async () => {
    rig = await createTestRig();
    rig.device.start = async () => {
      throw new Error('GPS indisponible');
    };
    await renderWithRig(<SummaryHarness originId={STATIONS.nation} />, rig);
    await userEvent.setup().press(screen.getByRole('button', { name: 'Me réveiller' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Le suivi n’a pas pu démarrer : GPS indisponible',
    );
    expect(rig.services.trip.getState().phase).toBe('idle');
    expect(rig.services.favorites.list()).toEqual([]);
    expect(screen.getByRole('button', { name: 'Me réveiller' })).toBeEnabled();
  });

  it('marks options unavailable when the trip is too short', async () => {
    rig = await createTestRig();
    await renderWithRig(<SummaryHarness originId={STATIONS.lesSablons} />, rig);
    expect(screen.getByRole('radio', { name: /^1 arrêt avant/ })).toBeEnabled();
    expect(screen.getByRole('radio', { name: /^3 arrêts avant/ })).toBeDisabled();
  });
});

describe('active trip and alarm, connected', () => {
  let rig: TestRig;
  afterEach(() => rig.dispose());

  it('describes the trip in progress from the controller state', async () => {
    rig = await createTestRig();
    await startTrip(rig);
    const { result } = await renderHook(() => useTripInProgressViewModel(), {
      wrapper: rigWrapper(rig),
    });
    const vm = result.current;
    if (vm.status !== 'active') throw new Error('trajet attendu');
    expect(vm.props.headsign).toBe('La Défense (Grande Arche)');
    expect(vm.props.stopsBeforeWake).toBe(19);
    expect(vm.props.stops[0]).toMatchObject({ name: 'Nation', state: 'current', role: 'origin' });
    expect(vm.props.stops.at(-2)).toMatchObject({ name: 'Esplanade de la Défense', role: 'wake' });
    expect(vm.props.signal).toEqual({ quality: 'none', label: 'aucune position pour l’instant' });
    expect(vm.props.safetyNetLabel).toMatch(/^\d\d:\d\d$/);
    expect(vm.props.undoVisible).toBe(true);
    expect(vm.props.simulated).toBe(false);
  });

  it('shows trip issues in plain words, saying what still works', async () => {
    rig = await createTestRig();
    await startTrip(rig);
    const { result } = await renderHook(() => useTripInProgressViewModel(), {
      wrapper: rigWrapper(rig),
    });
    await act(async () => {
      rig.device.errors.emit({ code: 'locationUnavailable', message: 'GPS perdu' });
    });
    const vm = result.current;
    if (vm.status !== 'active') throw new Error('trajet attendu');
    expect(vm.props.issues).toEqual([
      {
        id: expect.stringMatching(/^trackingLost-/),
        title: 'Localisation perdue',
        message: expect.stringMatching(/^L'alarme de secours reste programmée à \d\d:\d\d\.$/),
      },
    ]);
  });

  it('hides the undo banner after 5 s', async () => {
    jest.useFakeTimers();
    try {
      rig = await createTestRig();
      await startTrip(rig);
      const { result } = await renderHook(() => useTripInProgressViewModel(), {
        wrapper: rigWrapper(rig),
      });
      rig.clock.advance(5_000);
      await act(async () => {
        jest.advanceTimersByTime(5_000);
      });
      const vm = result.current;
      expect(vm.status === 'active' && vm.props.undoVisible).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it('rings, then « Je suis réveillé » acknowledges the alarm', async () => {
    rig = await createTestRig();
    await startTrip(rig);
    await act(async () => {
      rig.device.nativeAlarms.emit({ source: 'geofence', at: rig.clock.now() });
      await rig.services.trip.settled();
    });
    expect(rig.services.trip.getState().phase).toBe('alarming');
    await renderWithRig(<AlarmHarness />, rig);
    expect(
      screen.getByRole('header', { name: 'Descends à La Défense, dans 1 arrêt' }),
    ).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Je suis réveillé' }));
    await waitFor(() => expect(rig.services.trip.getState().phase).toBe('awake'));
  });
});

describe('alarm that cannot play', () => {
  let rig: TestRig;
  afterEach(() => rig.dispose());

  it('keeps the alarm screen and says when the safety net will ring', async () => {
    rig = await createTestRig();
    rig.player.play = async () => {
      throw new Error('session audio refusée');
    };
    await startTrip(rig);
    await act(async () => {
      rig.device.fixes.emit({
        position: { lat: 48.88814, lon: 2.24979 },
        accuracyMeters: 20,
        timestamp: rig.clock.now(),
        source: 'gps',
      });
      await rig.services.trip.settled();
    });
    await renderWithRig(<AlarmHarness />, rig);
    expect(rig.services.trip.getState()).toMatchObject({ phase: 'alarming', playbackFailed: true });
    expect(
      screen.getByText(/^L'alarme n'a pas pu jouer : l'alarme de secours sonnera à \d\d:\d\d\.$/),
    ).toBeOnTheScreen();
  });
});

describe('global trip navigation', () => {
  let rig: TestRig;
  afterEach(() => rig.dispose());

  function navigation(): jest.Mocked<TripNavigation> {
    return { showTrip: jest.fn(), showAlarm: jest.fn(), showHome: jest.fn() };
  }

  it('leaves a local start to its caller, then follows the alarm and the wake-up', async () => {
    rig = await createTestRig();
    const nav = navigation();
    await renderHook(() => useTripNavigation(nav, true), { wrapper: rigWrapper(rig) });

    await act(() => startTrip(rig));
    expect(nav.showTrip).not.toHaveBeenCalled();

    await act(async () => {
      rig.device.nativeAlarms.emit({ source: 'geofence', at: rig.clock.now() });
      await rig.services.trip.settled();
    });
    expect(nav.showAlarm).toHaveBeenCalledTimes(1);

    // Acquittée depuis l'UI système : le lecteur natif signale l'arrêt.
    await act(async () => {
      rig.player.events.emit({ type: 'stopped', at: rig.clock.now() });
      await rig.services.trip.settled();
    });
    await waitFor(() => expect(rig.services.trip.getState().phase).toBe('idle'));
    expect(nav.showHome).toHaveBeenCalledTimes(1);
    expect(nav.showAlarm).toHaveBeenCalledTimes(1);
  });

  it('opens the trip screen for a trip restored at launch', async () => {
    rig = await createTestRig();
    await startTrip(rig);
    const nav = navigation();
    await renderHook(() => useTripNavigation(nav, true), {
      wrapper: rigWrapper(rig, { status: 'done', restored: true }),
    });
    expect(nav.showTrip).toHaveBeenCalledTimes(1);
  });

  it('waits for the navigation to be ready, then shows the restored trip once', async () => {
    rig = await createTestRig();
    await startTrip(rig);
    const nav = navigation();
    const { rerender } = await renderHook(
      ({ ready }: { ready: boolean }) => useTripNavigation(nav, ready),
      {
        initialProps: { ready: false },
        wrapper: rigWrapper(rig, { status: 'done', restored: true }),
      },
    );
    expect(nav.showTrip).not.toHaveBeenCalled();
    await rerender({ ready: true });
    expect(nav.showTrip).toHaveBeenCalledTimes(1);
    await rerender({ ready: true });
    expect(nav.showTrip).toHaveBeenCalledTimes(1);
  });

  it('shows a restored alarm once the navigation is ready', async () => {
    rig = await createTestRig();
    await startTrip(rig);
    await act(async () => {
      rig.device.nativeAlarms.emit({ source: 'geofence', at: rig.clock.now() });
      await rig.services.trip.settled();
    });
    const nav = navigation();
    const { rerender } = await renderHook(
      ({ ready }: { ready: boolean }) => useTripNavigation(nav, ready),
      {
        initialProps: { ready: false },
        wrapper: rigWrapper(rig, { status: 'done', restored: true }),
      },
    );
    expect(nav.showAlarm).not.toHaveBeenCalled();
    await rerender({ ready: true });
    expect(nav.showAlarm).toHaveBeenCalledTimes(1);
    expect(nav.showTrip).not.toHaveBeenCalled();
  });

  it('goes home after a cancel, but not after a failed start', async () => {
    rig = await createTestRig();
    const nav = navigation();
    await renderHook(() => useTripNavigation(nav, true), { wrapper: rigWrapper(rig) });
    await act(() => startTrip(rig));
    await act(() => rig.services.trip.cancel());
    await waitFor(() => expect(nav.showHome).toHaveBeenCalledTimes(1));
    expect(rig.services.trip.getState().phase).toBe('idle');

    rig.device.start = async () => {
      throw new Error('GPS indisponible');
    };
    await act(async () => {
      await rig.services.trip.start(
        {
          lineId: METRO_1,
          destinationId: STATIONS.laDefense,
          origin: { kind: 'station', stationId: STATIONS.nation },
          wakeStopsBefore: 1,
        },
        rig.services.settings.loadAlarmSettings(),
      );
    });
    expect(rig.services.trip.getState().phase).toBe('idle');
    expect(nav.showHome).toHaveBeenCalledTimes(1);
  });
});
