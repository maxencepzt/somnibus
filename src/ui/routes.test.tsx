import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { BackHandler } from 'react-native';

/**
 * Fumée de navigation sur les vraies routes de src/app. Ce test vit hors de src/app pour ne pas être
 * pris pour une route. Le bouton à appui maintenu (Reanimated) est remplacé : son comportement est
 * couvert par ses propres tests.
 */
jest.mock('@/ui/components/HoldToConfirmButton', () =>
  jest.requireActual('@/ui/testing/HoldToConfirmButtonStub'),
);

const APP_DIR = './src/app';

describe('routes', () => {
  afterEach(() => jest.restoreAllMocks());

  it('opens on the home screen with the sample favorites', async () => {
    await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(screen.getByRole('header', { name: 'Somnibus' })).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: /^Métro ligne 1 vers La Défense/ }),
    ).toBeOnTheScreen();
  });

  it('walks the new-trip flow down to the summary', async () => {
    const view = await renderRouter(APP_DIR, { initialUrl: '/' });
    await fireEvent.press(screen.getByRole('button', { name: 'Nouveau trajet' }));
    expect(view.getPathname()).toBe('/trip/line');
    const [metro1] = screen.getAllByRole('button', { name: 'Métro ligne 1' });
    if (metro1 === undefined) throw new Error('Métro ligne 1 introuvable');
    await fireEvent.press(metro1);
    expect(view.getPathname()).toBe('/trip/destination');
    await fireEvent.press(screen.getByRole('button', { name: 'La Défense' }));
    expect(view.getPathname()).toBe('/trip/summary');
    expect(screen.getByLabelText('Réveil à Esplanade de la Défense')).toBeOnTheScreen();
  });

  it.each([
    ['/trip/active', 'header', 'vers La Défense'],
    ['/settings', 'header', 'Réglages'],
    ['/settings/alarm', 'header', 'Alarme'],
    ['/settings/bench', 'header', "Banc d'essai"],
    ['/settings/about', 'header', 'À propos'],
    ['/onboarding', 'header', 'Suivre ton trajet'],
    ['/trip/line', 'button', 'RER B'],
  ] as const)('renders %s', async (url, role, name) => {
    await renderRouter(APP_DIR, { initialUrl: url });
    expect(screen.getAllByRole(role, { name }).length).toBeGreaterThan(0);
  });

  it('shows the alarm full screen and swallows the Android back button', async () => {
    const addListener = jest.spyOn(BackHandler, 'addEventListener');
    await renderRouter(APP_DIR, { initialUrl: '/alarm' });
    expect(screen.getByRole('button', { name: 'Je suis réveillé' })).toBeOnTheScreen();
    const handler = addListener.mock.calls.find(([event]) => event === 'hardwareBackPress')?.[1];
    expect((handler as (() => boolean) | undefined)?.()).toBe(true);
  });
});
