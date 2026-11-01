import { act, screen, userEvent, waitFor } from '@testing-library/react-native';

import { buildAlarmProgramForPlan, DEFAULT_ALARM_SETTINGS, planTrip } from '@/domain';

import { HomeScreen } from '../screens/HomeScreen';
import { PreflightSheet } from '../screens/PreflightSheet';
import {
  createTestRig,
  METRO_1,
  NEAR_NATION,
  renderWithRig,
  STATIONS,
  type TestRig,
} from '../testing/services';
import { useHomeViewModel } from './useHomeViewModel';

const onOpenAlarmSettings = jest.fn();
const onTripStarted = jest.fn();

function HomeHarness() {
  const {
    launcher,
    refreshPermissions: _r,
    removeFavorite: _rm,
    favoriteName: _n,
    ...vm
  } = useHomeViewModel({ onOpenAlarmSettings, onTripStarted });
  return (
    <>
      <HomeScreen {...vm} onNewTrip={jest.fn()} onOpenSettings={jest.fn()} />
      <PreflightSheet {...launcher.sheet} />
    </>
  );
}

function addFavorite(rig: TestRig, originId: string | null = STATIONS.nation) {
  rig.services.favorites.save({
    id: 'fav-1',
    lineId: METRO_1,
    originId,
    destinationId: STATIONS.laDefense,
    wakeStopsBefore: 1,
    createdAt: 0,
    lastUsedAt: null,
    order: 0,
  });
}

describe('home, connected', () => {
  let rig: TestRig;
  afterEach(() => rig.dispose());

  it('shows the real favorites with the wake stop computed by planTrip', async () => {
    rig = await createTestRig();
    addFavorite(rig);
    await renderWithRig(<HomeHarness />, rig);
    expect(
      screen.getByRole('button', {
        name: 'Métro ligne 1 vers La Défense. Réveil à Esplanade de la Défense. Depuis Nation.',
      }),
    ).toBeOnTheScreen();
  });

  it('starts a favorite in one tap and marks it used', async () => {
    rig = await createTestRig();
    addFavorite(rig);
    await renderWithRig(<HomeHarness />, rig);
    await userEvent.setup().press(screen.getByRole('button', { name: /^Métro ligne 1/ }));
    await waitFor(() => expect(rig.services.trip.getState().phase).toBe('riding'));
    expect(rig.device.startCount).toBe(1);
    expect(rig.services.favorites.list()[0]?.lastUsedAt).toBe(rig.clock.now());
    expect(onTripStarted).toHaveBeenCalledWith(
      expect.objectContaining({ notice: 'Alarme de secours pas encore autorisée' }),
    );
  });

  it('asks for confirmation without headphones, then leaves in vibration mode', async () => {
    rig = await createTestRig();
    rig.audio.route = { headphones: false, kind: 'none' };
    addFavorite(rig);
    await renderWithRig(<HomeHarness />, rig);
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: /^Métro ligne 1/ }));
    expect(
      await screen.findByRole('header', { name: 'Aucun écouteur connecté' }),
    ).toBeOnTheScreen();
    expect(rig.services.trip.getState().phase).toBe('idle');
    await user.press(screen.getByRole('button', { name: 'Partir en vibration' }));
    await waitFor(() => expect(rig.services.trip.getState().phase).toBe('riding'));
    expect(screen.queryByRole('header', { name: 'Aucun écouteur connecté' })).not.toBeOnTheScreen();
  });

  it('sends to the alarm settings from the sheet', async () => {
    rig = await createTestRig();
    rig.audio.route = { headphones: false, kind: 'none' };
    addFavorite(rig);
    await renderWithRig(<HomeHarness />, rig);
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: /^Métro ligne 1/ }));
    await user.press(await screen.findByRole('button', { name: 'Choisir une autre alarme' }));
    expect(onOpenAlarmSettings).toHaveBeenCalled();
  });

  it('blocks the start when location is denied and opens the settings', async () => {
    rig = await createTestRig();
    rig.permissions.statuses.set('locationForeground', 'denied');
    addFavorite(rig);
    await renderWithRig(<HomeHarness />, rig);
    const user = userEvent.setup();
    expect(await screen.findByLabelText(/^Attention : Localisation refusée/)).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: /^Métro ligne 1/ }));
    expect(await screen.findByText('Le trajet ne peut pas démarrer.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Partir/ })).not.toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Ouvrir les réglages' }));
    expect(rig.permissions.settingsOpened).toEqual(['locationForeground']);
    expect(rig.services.trip.getState().phase).toBe('idle');
  });

  it('requests location when it was never asked, then starts', async () => {
    rig = await createTestRig({ grant: ['locationAlways', 'notifications', 'alarms'] });
    addFavorite(rig);
    await renderWithRig(<HomeHarness />, rig);
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: /^Métro ligne 1/ }));
    await user.press(await screen.findByRole('button', { name: 'Autoriser la localisation' }));
    await waitFor(() => expect(rig.services.trip.getState().phase).toBe('riding'));
  });

  it('uses the current position for a favorite without origin', async () => {
    rig = await createTestRig({ position: NEAR_NATION });
    addFavorite(rig, null);
    await renderWithRig(<HomeHarness />, rig);
    expect(screen.getByText('depuis ta position')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: /^Métro ligne 1/ }));
    await waitFor(() => expect(rig.services.trip.getState().phase).toBe('riding'));
  });

  it('explains when the position is missing for such a favorite', async () => {
    rig = await createTestRig({ position: null });
    addFavorite(rig, null);
    await renderWithRig(<HomeHarness />, rig);
    await userEvent.setup().press(screen.getByRole('button', { name: /^Métro ligne 1/ }));
    expect(await screen.findByText(/Position introuvable/)).toBeOnTheScreen();
  });

  it('warns about notifications and fixes that permission only', async () => {
    rig = await createTestRig({ grant: ['locationForeground', 'locationAlways', 'alarms'] });
    await renderWithRig(<HomeHarness />, rig);
    expect(
      await screen.findByLabelText(/^Attention : Notifications pas encore autorisées/),
    ).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Corriger' }));
    await waitFor(() => expect(rig.permissions.statuses.get('notifications')).toBe('granted'));
    await waitFor(() =>
      expect(screen.queryByLabelText(/Notifications pas encore autorisées/)).not.toBeOnTheScreen(),
    );
  });

  it('opens the settings of a refused exact alarm on Android', async () => {
    rig = await createTestRig({
      grant: ['locationForeground', 'locationAlways', 'notifications', 'fullScreenIntent'],
    });
    rig.deviceInfo.info = { platform: 'android', osVersion: '16', manufacturer: 'samsung' };
    rig.permissions.statuses.set('exactAlarm', 'denied');
    await renderWithRig(<HomeHarness />, rig);
    expect(
      await screen.findByLabelText(/^Attention : Alarme de secours refusée/),
    ).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Corriger' }));
    expect(rig.permissions.settingsOpened).toEqual(['exactAlarm']);
  });

  it('tells that a trip could not be resumed, until dismissed', async () => {
    rig = await createTestRig();
    const plan = planTrip(
      rig.services.network,
      {
        lineId: METRO_1,
        destinationId: STATIONS.laDefense,
        origin: { kind: 'station', stationId: STATIONS.nation },
        wakeStopsBefore: 1,
      },
      rig.clock.now(),
    );
    if (!plan.ok) throw new Error('plan attendu');
    rig.device.restorable = {
      sessionId: 'old',
      plan: plan.value,
      program: buildAlarmProgramForPlan(
        DEFAULT_ALARM_SETTINGS,
        { headphones: true, kind: 'wired' },
        plan.value,
      ),
      alarming: false,
    };
    rig.device.start = async () => {
      throw new Error('service tué');
    };
    expect(await rig.services.trip.restore()).toBe(false);
    await renderWithRig(<HomeHarness />, rig);
    expect(screen.getByLabelText(/^Attention : Trajet interrompu/)).toBeOnTheScreen();
    expect(screen.getByText(/devrait sonner à \d\d:\d\d, sans certitude/)).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Compris' }));
    expect(screen.queryByLabelText(/Trajet interrompu/)).not.toBeOnTheScreen();
    expect(rig.services.trip.getIssues()).toEqual([]);
  });

  it('shows the simulated mode while it is on', async () => {
    rig = await createTestRig();
    rig.services.tracking.use('simulated');
    await renderWithRig(<HomeHarness />, rig);
    expect(screen.getByLabelText(/^Mode simulé actif/)).toBeOnTheScreen();
  });

  it('shows an info banner when « Always » location is missing', async () => {
    rig = await createTestRig({ grant: ['locationForeground', 'notifications', 'alarms'] });
    await renderWithRig(<HomeHarness />, rig);
    await act(async () => undefined);
    expect(await screen.findByLabelText(/^Localisation « Toujours » désactivée/)).toBeOnTheScreen();
  });

  it('reports a busy controller in plain words', async () => {
    rig = await createTestRig();
    addFavorite(rig);
    await rig.services.trip.start(
      {
        lineId: METRO_1,
        destinationId: STATIONS.laDefense,
        origin: { kind: 'station', stationId: STATIONS.nation },
        wakeStopsBefore: 1,
      },
      rig.services.settings.loadAlarmSettings(),
    );
    await renderWithRig(<HomeHarness />, rig);
    await userEvent.setup().press(screen.getByRole('button', { name: /^Métro ligne 1/ }));
    expect(await screen.findByText('Un trajet est déjà en cours.')).toBeOnTheScreen();
  });
});
