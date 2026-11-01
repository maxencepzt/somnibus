import { act, fireEvent, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import type { TimelineStop } from '../components/StopTimeline';
import { renderWithTheme } from '../testing/render';
import { TripInProgressScreen, type TripInProgressScreenProps } from './TripInProgressScreen';

jest.mock('react-native-reanimated', () => jest.requireActual('@/ui/testing/reanimatedMock'));

const stops: TimelineStop[] = [
  { id: 'na', name: 'Nation', state: 'passed', role: 'origin' },
  { id: 'gl', name: 'Gare de Lyon', state: 'current' },
  { id: 'es', name: 'Esplanade de la Défense', state: 'upcoming', role: 'wake' },
  { id: 'ld', name: 'La Défense', state: 'upcoming', role: 'destination' },
];

function props(overrides: Partial<TripInProgressScreenProps> = {}): TripInProgressScreenProps {
  return {
    line: { mode: 'metro', shortName: '1', color: '#FFCD00' },
    headsign: 'La Défense',
    stopsBeforeWake: 3,
    stops,
    safetyNetLabel: '8 h 42',
    signal: { quality: 'approximate', label: 'approximatif (réseau)' },
    onStop: jest.fn(),
    ...overrides,
  };
}

describe('TripInProgressScreen', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('shows the big stop counter, the timeline and the status in text', async () => {
    await renderWithTheme(<TripInProgressScreen {...props()} />);
    expect(screen.getByRole('header', { name: 'vers La Défense' })).toBeOnTheScreen();
    expect(screen.getByText('3')).toHaveStyle({ fontSize: 96 });
    expect(screen.getByLabelText('3 arrêts avant le réveil')).toBeOnTheScreen();
    expect(screen.getByLabelText('Gare de Lyon, tu es ici')).toBeOnTheScreen();
    expect(screen.getByText('Alarme de secours : 8 h 42')).toBeOnTheScreen();
    expect(screen.getByText('Signal : approximatif (réseau)')).toBeOnTheScreen();
  });

  it('uses the singular for one stop', async () => {
    await renderWithTheme(<TripInProgressScreen {...props({ stopsBeforeWake: 1 })} />);
    expect(screen.getByLabelText('1 arrêt avant le réveil')).toBeOnTheScreen();
  });

  it('announces each station passed, but not the first display', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const view = await renderWithTheme(<TripInProgressScreen {...props()} />);
    expect(announce).not.toHaveBeenCalled();
    await view.rerender(<TripInProgressScreen {...props({ stopsBeforeWake: 2 })} />);
    expect(announce).toHaveBeenCalledWith('2 arrêts avant le réveil');
  });

  it('asks for a 1 s hold before stopping', async () => {
    jest.useFakeTimers();
    const p = props();
    await renderWithTheme(<TripInProgressScreen {...p} />);
    const stop = screen.getByRole('button', { name: 'Arrêter le trajet' });
    await fireEvent(stop, 'pressIn');
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(p.onStop).toHaveBeenCalledTimes(1);
  });

  it('offers an undo banner right after the start', async () => {
    const onUndo = jest.fn();
    await renderWithTheme(<TripInProgressScreen {...props({ undoVisible: true, onUndo })} />);
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeOnTheScreen();
  });
});

describe('TripInProgressScreen issues and notices', () => {
  afterEach(() => jest.restoreAllMocks());

  it('shows only the latest issue, counts the others and announces new ones', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    announce.mockClear();
    const first = { id: 'a', title: 'Localisation perdue', message: 'Le réveil reste actif.' };
    const second = { id: 'b', title: 'Incident technique', message: 'Le réveil reste actif.' };
    const view = await renderWithTheme(<TripInProgressScreen {...props({ issues: [first] })} />);
    expect(announce).not.toHaveBeenCalled();
    await view.rerender(<TripInProgressScreen {...props({ issues: [first, second] })} />);
    expect(announce).toHaveBeenCalledWith('Incident technique. Le réveil reste actif.');
    expect(screen.getByText('Incident technique')).toBeOnTheScreen();
    expect(screen.queryByText('Localisation perdue')).not.toBeOnTheScreen();
    expect(screen.getByText('+1 autre incident (détail dans le journal)')).toBeOnTheScreen();
  });

  it('shows the start notice during the undo window', async () => {
    await renderWithTheme(
      <TripInProgressScreen
        {...props({
          undoVisible: true,
          onUndo: jest.fn(),
          startNotice: 'Économie de batterie active',
        })}
      />,
    );
    expect(screen.getByText('À savoir : Économie de batterie active')).toBeOnTheScreen();
  });

  it('shows each trip issue as a warning banner', async () => {
    await renderWithTheme(
      <TripInProgressScreen
        {...props({
          issues: [
            {
              id: 'i1',
              title: 'Localisation perdue',
              message: "L'alarme de secours reste programmée à 08:42.",
            },
          ],
        })}
      />,
    );
    expect(
      screen.getByLabelText(
        "Attention : Localisation perdue. L'alarme de secours reste programmée à 08:42.",
      ),
    ).toBeOnTheScreen();
  });
});
