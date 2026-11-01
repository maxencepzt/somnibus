import { fireEvent, screen, userEvent } from '@testing-library/react-native';

import { renderWithTheme } from '../testing/render';
import { FavoriteCard, type FavoriteCardModel } from './FavoriteCard';
import { StationRow } from './StationRow';
import { StopTimeline, type TimelineStop } from './StopTimeline';

const favorite: FavoriteCardModel = {
  id: 'fav-1',
  line: { mode: 'metro', shortName: '1', color: '#FFCD00' },
  destinationName: 'La Défense',
  wakeStationName: 'Esplanade de la Défense',
  originName: 'Nation',
};

describe('FavoriteCard', () => {
  it('reads the whole trip in one label and is at least 88 pt tall', async () => {
    await renderWithTheme(<FavoriteCard favorite={favorite} onPress={jest.fn()} />);
    const card = screen.getByRole('button', {
      name: 'Métro ligne 1 vers La Défense. Réveil à Esplanade de la Défense. Depuis Nation.',
    });
    expect(card).toHaveStyle({ minHeight: 88 });
    expect(screen.getByText('→ La Défense')).toBeOnTheScreen();
    expect(screen.getByText('réveil à Esplanade de la Défense')).toBeOnTheScreen();
    expect(screen.getByText('depuis Nation')).toBeOnTheScreen();
  });

  it('says « ta position » when the origin comes from the location', async () => {
    await renderWithTheme(
      <FavoriteCard favorite={{ ...favorite, originName: null }} onPress={jest.fn()} />,
    );
    expect(screen.getByText('depuis ta position')).toBeOnTheScreen();
  });

  it('starts the trip on press and opens options on long press', async () => {
    const onPress = jest.fn();
    const onLongPress = jest.fn();
    await renderWithTheme(
      <FavoriteCard favorite={favorite} onPress={onPress} onLongPress={onLongPress} />,
    );
    const card = screen.getByRole('button');
    const user = userEvent.setup();
    await user.press(card);
    expect(onPress).toHaveBeenCalledWith('fav-1');
    await user.longPress(card);
    expect(onLongPress).toHaveBeenCalledWith('fav-1');
  });

  it('exposes the long-press options as an accessibility action', async () => {
    const onLongPress = jest.fn();
    await renderWithTheme(
      <FavoriteCard favorite={favorite} onPress={jest.fn()} onLongPress={onLongPress} />,
    );
    const card = screen.getByRole('button');
    expect(card).toHaveProp('accessibilityHint', 'Lance le trajet. Appui long pour modifier.');
    await fireEvent(card, 'accessibilityAction', { nativeEvent: { actionName: 'longpress' } });
    expect(onLongPress).toHaveBeenCalledWith('fav-1');
  });
});

describe('StationRow', () => {
  it('marks the nearest station with the word « ici », not only an icon', async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <StationRow name="Nation" isHere onPress={onPress} accessibilityHint="Choisir" />,
    );
    const row = screen.getByRole('button', { name: 'Nation, tu es ici' });
    expect(row).toHaveStyle({ minHeight: 56 });
    expect(screen.getByText('📍 ici')).toBeOnTheScreen();
    await userEvent.setup().press(row);
    expect(onPress).toHaveBeenCalled();
  });

  it('shows the selected state', async () => {
    await renderWithTheme(
      <StationRow name="Bastille" selected note="départ actuel" onPress={jest.fn()} />,
    );
    expect(screen.getByRole('button', { name: 'Bastille, départ actuel' })).toBeSelected();
  });
});

describe('StopTimeline', () => {
  const stops: TimelineStop[] = [
    { id: 'a', name: 'Nation', state: 'passed', role: 'origin' },
    { id: 'b', name: 'Gare de Lyon', state: 'current' },
    { id: 'c', name: 'Bastille', state: 'upcoming' },
    { id: 'd', name: 'Esplanade de la Défense', state: 'upcoming', role: 'wake' },
    { id: 'e', name: 'La Défense', state: 'upcoming', role: 'destination' },
  ];

  it('spells out position, wake stop and destination in text', async () => {
    await renderWithTheme(<StopTimeline stops={stops} />);
    expect(screen.getByText('← tu es ici')).toBeOnTheScreen();
    expect(screen.getByText('réveil')).toBeOnTheScreen();
    expect(screen.getByText('descente')).toBeOnTheScreen();
    expect(screen.getByText('départ')).toBeOnTheScreen();
  });

  it('gives each stop a complete accessibility label', async () => {
    await renderWithTheme(<StopTimeline stops={stops} />);
    expect(screen.getByLabelText('Nation, départ, déjà passée')).toBeOnTheScreen();
    expect(screen.getByLabelText('Gare de Lyon, tu es ici')).toBeOnTheScreen();
    expect(screen.getByLabelText('Esplanade de la Défense, réveil')).toBeOnTheScreen();
    expect(screen.getByLabelText('La Défense, descente')).toBeOnTheScreen();
  });
});
