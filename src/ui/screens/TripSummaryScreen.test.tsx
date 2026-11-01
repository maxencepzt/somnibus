import { screen, userEvent } from '@testing-library/react-native';
import { useState } from 'react';

import type { WakeStopsBefore } from '@/domain/planning/types';

import { renderWithTheme } from '../testing/render';
import { TripSummaryScreen, type TripSummaryScreenProps } from './TripSummaryScreen';

function props(overrides: Partial<TripSummaryScreenProps> = {}): TripSummaryScreenProps {
  return {
    line: { mode: 'metro', shortName: '1', color: '#FFCD00' },
    originName: 'Nation',
    originFromPosition: true,
    destinationName: 'La Défense',
    wakeOptions: [
      { value: 1, stationName: 'Esplanade de la Défense', available: true },
      { value: 2, stationName: 'Pont de Neuilly', available: true },
      { value: 3, stationName: 'Les Sablons', available: true },
    ],
    wakeStopsBefore: 1,
    alarmSummary: 'vibration + écouteurs',
    saveAsFavorite: true,
    onChangeWakeStops: jest.fn(),
    onChangeSaveAsFavorite: jest.fn(),
    onEditOrigin: jest.fn(),
    onEditAlarm: jest.fn(),
    onStart: jest.fn(),
    onBack: jest.fn(),
    ...overrides,
  };
}

function Stateful(p: TripSummaryScreenProps) {
  const [n, setN] = useState<WakeStopsBefore>(p.wakeStopsBefore);
  return <TripSummaryScreen {...p} wakeStopsBefore={n} onChangeWakeStops={setN} />;
}

describe('TripSummaryScreen', () => {
  it('recaps the trip, the wake stop and the alarm mode', async () => {
    await renderWithTheme(<TripSummaryScreen {...props()} />);
    expect(screen.getByRole('header', { name: 'Nation → La Défense' })).toBeOnTheScreen();
    expect(screen.getByRole('text', { name: 'Métro ligne 1' })).toBeOnTheScreen();
    expect(screen.getByText('Départ : Nation (position)')).toBeOnTheScreen();
    expect(screen.getByLabelText('Réveil à Esplanade de la Défense')).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: 'Alarme : vibration + écouteurs' }),
    ).toBeOnTheScreen();
    expect(screen.getByRole('checkbox', { name: 'Enregistrer en favori' })).toBeChecked();
  });

  it('updates the wake stop when choosing 1, 2 or 3 stops before', async () => {
    await renderWithTheme(<Stateful {...props()} />);
    await userEvent
      .setup()
      .press(screen.getByRole('radio', { name: '3 arrêts avant, à Les Sablons' }));
    expect(screen.getByLabelText('Réveil à Les Sablons')).toBeOnTheScreen();
    expect(screen.getByText('arrêts avant')).toBeOnTheScreen();
  });

  it('disables options the trip is too short for', async () => {
    const p = props({
      wakeOptions: [
        { value: 1, stationName: 'Bérault', available: true },
        { value: 2, stationName: 'Bérault', available: false },
        { value: 3, stationName: 'Bérault', available: false },
      ],
    });
    await renderWithTheme(<TripSummaryScreen {...p} />);
    expect(screen.getByRole('radio', { name: /^3 arrêts avant/ })).toBeDisabled();
  });

  it('wires every action', async () => {
    const p = props();
    await renderWithTheme(<TripSummaryScreen {...p} />);
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Modifier le départ' }));
    await user.press(screen.getByRole('button', { name: /^Alarme/ }));
    await user.press(screen.getByRole('checkbox', { name: 'Enregistrer en favori' }));
    await user.press(screen.getByRole('button', { name: 'Me réveiller' }));
    await user.press(screen.getByRole('button', { name: 'Retour' }));
    expect(p.onEditOrigin).toHaveBeenCalled();
    expect(p.onEditAlarm).toHaveBeenCalled();
    expect(p.onChangeSaveAsFavorite).toHaveBeenCalledWith(false);
    expect(p.onStart).toHaveBeenCalled();
    expect(p.onBack).toHaveBeenCalled();
  });

  it('blocks the start and says why on a planning error', async () => {
    await renderWithTheme(
      <TripSummaryScreen
        {...props({ error: 'Tu es trop loin de la ligne : choisis ta station de départ.' })}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/trop loin de la ligne/);
    expect(screen.getByRole('button', { name: 'Me réveiller' })).toBeDisabled();
  });

  it('hides the favorite option for an existing favorite', async () => {
    await renderWithTheme(<TripSummaryScreen {...props({ canSaveAsFavorite: false })} />);
    expect(screen.queryByRole('checkbox')).not.toBeOnTheScreen();
  });
});
