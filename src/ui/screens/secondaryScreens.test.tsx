import { screen, userEvent } from '@testing-library/react-native';

import { renderWithTheme } from '../testing/render';
import { AboutScreen } from './AboutScreen';
import { BenchScreen, type BenchScreenProps } from './BenchScreen';
import { SettingsScreen } from './SettingsScreen';

describe('BenchScreen', () => {
  function props(overrides: Partial<BenchScreenProps> = {}): BenchScreenProps {
    return {
      tests: [
        { id: 'coreHaptics', label: 'Vibration · Core Haptics' },
        { id: 'safetyNet', label: 'Alarme de secours' },
      ],
      delaySeconds: 10,
      pending: null,
      onChangeDelay: jest.fn(),
      onRunTest: jest.fn(),
      onCancelPending: jest.fn(),
      onOpenSimulatedTrip: jest.fn(),
      onOpenJournal: jest.fn(),
      onBack: jest.fn(),
      ...overrides,
    };
  }

  it('lists the tests and launches one after the chosen delay', async () => {
    const p = props();
    await renderWithTheme(<BenchScreen {...p} />);
    expect(screen.getByRole('header', { name: "Banc d'essai" })).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: '10 secondes' })).toBeChecked();
    const run = screen.getByRole('button', { name: 'Lancer : Vibration · Core Haptics' });
    expect(run).toHaveProp('accessibilityHint', 'Démarre dans 10 secondes.');
    const user = userEvent.setup();
    await user.press(run);
    expect(p.onRunTest).toHaveBeenCalledWith('coreHaptics');
    await user.press(screen.getByRole('radio', { name: '30 secondes' }));
    expect(p.onChangeDelay).toHaveBeenCalledWith(30);
  });

  it('shows the countdown with a cancel action', async () => {
    const p = props({ pending: { label: 'Alarme de secours', secondsLeft: 7 } });
    await renderWithTheme(<BenchScreen {...p} />);
    expect(screen.getByText('Alarme de secours dans 7 s')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Annuler' }));
    expect(p.onCancelPending).toHaveBeenCalled();
  });

  it('links to the simulated trip and the journal', async () => {
    const p = props();
    await renderWithTheme(<BenchScreen {...p} />);
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Trajet simulé (métro 1)' }));
    await user.press(screen.getByRole('button', { name: 'Journal des trajets' }));
    expect(p.onOpenSimulatedTrip).toHaveBeenCalled();
    expect(p.onOpenJournal).toHaveBeenCalled();
  });
});

describe('AboutScreen', () => {
  it('shows the data attribution it receives and opens its links', async () => {
    const onOpenUrl = jest.fn();
    await renderWithTheme(
      <AboutScreen
        appVersion="0.1.0"
        dataSource={{
          attribution: 'Données : Île-de-France Mobilités',
          license: 'ODbL',
          licenseUrl: 'https://opendatacommons.org/licenses/odbl/',
          url: 'https://data.iledefrance-mobilites.fr/',
        }}
        onOpenUrl={onOpenUrl}
        onBack={jest.fn()}
      />,
    );
    expect(screen.getByText('Données : Île-de-France Mobilités')).toBeOnTheScreen();
    expect(screen.getByText('Version 0.1.0')).toBeOnTheScreen();
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Licence : ODbL' }));
    await user.press(screen.getByRole('button', { name: 'Source des données' }));
    expect(onOpenUrl).toHaveBeenNthCalledWith(1, 'https://opendatacommons.org/licenses/odbl/');
    expect(onOpenUrl).toHaveBeenNthCalledWith(2, 'https://data.iledefrance-mobilites.fr/');
  });
});

describe('SettingsScreen', () => {
  it('links to each settings page', async () => {
    const p = {
      alarmSummary: 'Son + vibration, écouteurs seulement',
      onOpenAlarm: jest.fn(),
      onOpenPermissions: jest.fn(),
      onOpenBench: jest.fn(),
      onOpenAbout: jest.fn(),
      onBack: jest.fn(),
    };
    await renderWithTheme(<SettingsScreen {...p} />);
    const user = userEvent.setup();
    await user.press(
      screen.getByRole('button', { name: 'Alarme : Son + vibration, écouteurs seulement' }),
    );
    await user.press(screen.getByRole('button', { name: 'Autorisations' }));
    await user.press(screen.getByRole('button', { name: "Banc d'essai : Développeur" }));
    await user.press(screen.getByRole('button', { name: 'À propos' }));
    expect(p.onOpenAlarm).toHaveBeenCalled();
    expect(p.onOpenPermissions).toHaveBeenCalled();
    expect(p.onOpenBench).toHaveBeenCalled();
    expect(p.onOpenAbout).toHaveBeenCalled();
  });
});
