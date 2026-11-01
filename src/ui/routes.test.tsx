import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { BackHandler } from 'react-native';

import { createTestRig, METRO_1, NEAR_NATION, STATIONS, type TestRig } from './testing/services';

/**
 * Navigation sur les vraies routes de src/app, avec les vrais services branchés sur le réseau de
 * fixture et les faux adaptateurs. Ce test vit hors de src/app pour ne pas être pris pour une route.
 * Le bouton à appui maintenu (Reanimated) est remplacé : il a ses propres tests.
 */
jest.mock('@/ui/components/HoldToConfirmButton', () =>
  jest.requireActual('@/ui/testing/HoldToConfirmButtonStub'),
);

const mockRuntime: { rig: TestRig | null } = { rig: null };

jest.mock('@/bootstrap/runtime', () => ({
  createRuntimeServices: async () => {
    if (mockRuntime.rig === null) throw new Error('rig absent');
    return mockRuntime.rig.services;
  },
}));

const APP_DIR = './src/app';

async function boot(url: string, options: Parameters<typeof createTestRig>[0] = {}) {
  const rig = await createTestRig(options);
  mockRuntime.rig = rig;
  const view = await renderRouter(APP_DIR, { initialUrl: url });
  return { rig, view };
}

function addFavorite(rig: TestRig) {
  rig.services.favorites.save({
    id: 'fav-1',
    lineId: METRO_1,
    originId: STATIONS.nation,
    destinationId: STATIONS.laDefense,
    wakeStopsBefore: 1,
    createdAt: 0,
    lastUsedAt: null,
    order: 0,
  });
}

describe('routes', () => {
  afterEach(() => {
    mockRuntime.rig?.dispose();
    mockRuntime.rig = null;
    jest.restoreAllMocks();
  });

  it('opens on the home screen once services are loaded', async () => {
    const rig = await createTestRig();
    addFavorite(rig);
    mockRuntime.rig = rig;
    await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(await screen.findByRole('header', { name: 'Somnibus' })).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: /^Métro ligne 1 vers La Défense/ }),
    ).toBeOnTheScreen();
  });

  it('sends a first launch to the onboarding', async () => {
    const rig = await createTestRig({ grant: [], onboardingDone: false });
    mockRuntime.rig = rig;
    const view = await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(await screen.findByRole('header', { name: 'Suivre ton trajet' })).toBeOnTheScreen();
    expect(view.getPathname()).toBe('/onboarding');
  });

  it('walks a new trip from the line to the trip in progress, then stops it', async () => {
    const { rig, view } = await boot('/', { position: NEAR_NATION });
    await fireEvent.press(await screen.findByRole('button', { name: 'Nouveau trajet' }));
    expect(view.getPathname()).toBe('/trip/line');
    const [metro1] = screen.getAllByRole('button', { name: 'Métro ligne 1' });
    if (metro1 === undefined) throw new Error('Métro ligne 1 introuvable');
    await fireEvent.press(metro1);
    expect(view.getPathname()).toBe('/trip/destination');
    await fireEvent.press(screen.getByRole('button', { name: 'La Défense' }));
    expect(view.getPathname()).toBe('/trip/summary');
    expect(await screen.findByLabelText('Réveil à Esplanade de la Défense')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Me réveiller' }));
    await waitFor(() => expect(view.getPathname()).toBe('/trip/active'));
    expect(await screen.findByRole('header', { name: /^vers La Défense/ })).toBeOnTheScreen();
    expect(rig.services.favorites.list()).toHaveLength(1);

    await fireEvent.press(screen.getByRole('button', { name: 'Arrêter le trajet' }));
    await waitFor(() => expect(view.getPathname()).toBe('/'));
    expect(rig.services.trip.getState().phase).toBe('idle');
    // Le favori enregistré au départ est déjà sur l'accueil.
    expect(
      await screen.findByRole('button', { name: /^Métro ligne 1 vers La Défense/ }),
    ).toBeOnTheScreen();
  });

  it('stays on the summary when tracking fails to start', async () => {
    const { rig, view } = await boot('/trip/summary?lineId=IDFM:C01371&destinationId=IDFM:71517', {
      position: NEAR_NATION,
    });
    rig.device.start = () =>
      new Promise((_, reject) => setTimeout(() => reject(new Error('GPS indisponible')), 10));
    await fireEvent.press(await screen.findByRole('button', { name: 'Me réveiller' }));
    expect(
      await screen.findByText('Le suivi n’a pas pu démarrer : GPS indisponible'),
    ).toBeOnTheScreen();
    expect(view.getPathname()).toBe('/trip/summary');
    expect(rig.services.trip.getState().phase).toBe('idle');
    expect(rig.services.favorites.list()).toEqual([]);
  });

  it('opens the alarm when it rings, and goes home once awake', async () => {
    const { rig, view } = await boot('/');
    await screen.findByRole('header', { name: 'Somnibus' });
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
    await act(async () => {
      rig.device.nativeAlarms.emit({ source: 'geofence', at: rig.clock.now() });
      await rig.services.trip.settled();
    });
    await waitFor(() => expect(view.getPathname()).toBe('/alarm'));
    await fireEvent.press(await screen.findByRole('button', { name: 'Je suis réveillé' }));
    await waitFor(() => expect(view.getPathname()).toBe('/'));
    expect(rig.services.trip.getState().phase).toBe('idle');
  });

  it.each([
    ['/settings', 'Réglages'],
    ['/settings/alarm', 'Alarme'],
    ['/settings/bench', "Banc d'essai"],
    ['/settings/journal', 'Journal des trajets'],
    ['/settings/about', 'À propos'],
  ])('renders %s', async (url, name) => {
    await boot(url);
    expect(await screen.findByRole('header', { name })).toBeOnTheScreen();
  });

  it('swallows the Android back button on the trip and alarm screens', async () => {
    const addListener = jest.spyOn(BackHandler, 'addEventListener');
    await boot('/alarm');
    expect(await screen.findByRole('header', { name: 'Pas d’alarme en cours' })).toBeOnTheScreen();
    // Le dernier écouteur enregistré est celui de l'écran (celui de la navigation vient avant).
    const handler = addListener.mock.calls
      .filter(([event]) => event === 'hardwareBackPress')
      .at(-1)?.[1] as (() => boolean) | undefined;
    expect(handler?.()).toBe(true);
  });
});
