import { screen, userEvent } from '@testing-library/react-native';

import type { FavoriteCardModel } from '../components';
import { renderWithTheme } from '../testing/render';
import { HomeScreen, type HomeScreenProps } from './HomeScreen';

const favorites: FavoriteCardModel[] = [
  {
    id: 'm1',
    line: { mode: 'metro', shortName: '1', color: '#FFCD00' },
    destinationName: 'La Défense',
    wakeStationName: 'Esplanade de la Défense',
    originName: 'Nation',
  },
  {
    id: 'rb',
    line: { mode: 'rer', shortName: 'B', color: '#5291CE' },
    destinationName: 'Massy-Palaiseau',
    wakeStationName: 'Massy-Verrières',
    originName: null,
  },
];

function props(overrides: Partial<HomeScreenProps> = {}): HomeScreenProps {
  return {
    favorites,
    permissionWarning: null,
    onStartFavorite: jest.fn(),
    onFavoriteOptions: jest.fn(),
    onNewTrip: jest.fn(),
    onOpenSettings: jest.fn(),
    onFixPermission: jest.fn(),
    ...overrides,
  };
}

describe('HomeScreen', () => {
  it('lists favorites under « Mes trajets » with the new-trip action at the bottom', async () => {
    await renderWithTheme(<HomeScreen {...props()} />);
    expect(screen.getByRole('header', { name: 'Somnibus' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Mes trajets' })).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: /^Métro ligne 1 vers La Défense/ }),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^RER B vers Massy-Palaiseau/ })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Nouveau trajet' })).toHaveStyle({ minHeight: 64 });
  });

  it('starts a favorite in one tap', async () => {
    const p = props();
    await renderWithTheme(<HomeScreen {...p} />);
    await userEvent.setup().press(screen.getByRole('button', { name: /^RER B/ }));
    expect(p.onStartFavorite).toHaveBeenCalledWith('rb');
  });

  it('shows only an explanation and the new-trip button without favorites', async () => {
    const p = props({ favorites: [] });
    await renderWithTheme(<HomeScreen {...p} />);
    expect(screen.queryByRole('header', { name: 'Mes trajets' })).not.toBeOnTheScreen();
    expect(screen.getByText(/te réveille un à trois arrêts avant/)).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Nouveau trajet' }));
    expect(p.onNewTrip).toHaveBeenCalled();
  });

  it('keeps a permission banner with a fix action', async () => {
    const p = props({
      permissionWarning: {
        title: 'Localisation « Toujours » désactivée',
        message: "Le réveil peut échouer si l'app est fermée.",
      },
    });
    await renderWithTheme(<HomeScreen {...p} />);
    expect(
      screen.getByLabelText(/^Attention : Localisation « Toujours » désactivée/),
    ).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Corriger' }));
    expect(p.onFixPermission).toHaveBeenCalled();
  });

  it('opens the settings', async () => {
    const p = props();
    await renderWithTheme(<HomeScreen {...p} />);
    await userEvent.setup().press(screen.getByRole('button', { name: 'Réglages' }));
    expect(p.onOpenSettings).toHaveBeenCalled();
  });
});
