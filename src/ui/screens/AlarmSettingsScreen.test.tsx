import { screen, userEvent } from '@testing-library/react-native';

import type { AlarmSettings } from '@/domain/alarm/types';

import { renderWithTheme } from '../testing/render';
import { AlarmSettingsScreen, type AlarmSettingsScreenProps } from './AlarmSettingsScreen';

const settings: AlarmSettings = {
  output: 'soundAndVibration',
  headphonesOnly: true,
  vibrationPatternId: 'crescendo',
  soundId: 'gentleChime',
  escalationDelaySeconds: 30,
};

function props(overrides: Partial<AlarmSettingsScreenProps> = {}): AlarmSettingsScreenProps {
  return {
    settings,
    vibrationPatterns: [
      { id: 'shortPulses', label: 'Impulsions courtes' },
      { id: 'longPulses', label: 'Impulsions longues' },
      { id: 'crescendo', label: 'Crescendo' },
      { id: 'heartbeat', label: 'Battement' },
    ],
    sounds: [
      { id: 'gentleChime', label: 'Carillon doux' },
      { id: 'classicAlarm', label: 'Réveil classique' },
    ],
    previewing: null,
    safetyNetNote: 'Sonne dans 10 s. Vérifie le volume « Alarmes et minuteurs ».',
    onChangeOutput: jest.fn(),
    onChangeHeadphonesOnly: jest.fn(),
    onSelectVibration: jest.fn(),
    onSelectSound: jest.fn(),
    onPreview: jest.fn(),
    onStopPreview: jest.fn(),
    onChangeEscalation: jest.fn(),
    onTestSafetyNet: jest.fn(),
    onBack: jest.fn(),
    ...overrides,
  };
}

describe('AlarmSettingsScreen', () => {
  it('shows the current choices as checked radios and boxes', async () => {
    await renderWithTheme(<AlarmSettingsScreen {...props()} />);
    expect(screen.getByRole('header', { name: 'Alarme' })).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Son + vibration. Le plus sûr.' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Crescendo' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Carillon doux' })).toBeChecked();
    expect(
      screen.getByRole('checkbox', { name: /^Son seulement dans les écouteurs/ }),
    ).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /^Si je ne réagis pas en 30 s/ })).toBeChecked();
  });

  it('separates choosing from previewing', async () => {
    const p = props();
    await renderWithTheme(<AlarmSettingsScreen {...p} />);
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Essayer la vibration Battement' }));
    expect(p.onPreview).toHaveBeenCalledWith({ kind: 'vibration', id: 'heartbeat' });
    expect(p.onSelectVibration).not.toHaveBeenCalled();
    await user.press(screen.getByRole('radio', { name: 'Battement' }));
    expect(p.onSelectVibration).toHaveBeenCalledWith('heartbeat');
    await user.press(screen.getByRole('button', { name: 'Écouter Réveil classique' }));
    expect(p.onPreview).toHaveBeenCalledWith({ kind: 'sound', id: 'classicAlarm' });
    await user.press(screen.getByRole('radio', { name: 'Réveil classique' }));
    expect(p.onSelectSound).toHaveBeenCalledWith('classicAlarm');
  });

  it('stops the running preview from its own button', async () => {
    const p = props({ previewing: { kind: 'sound', id: 'gentleChime' } });
    await renderWithTheme(<AlarmSettingsScreen {...p} />);
    await userEvent.setup().press(screen.getByRole('button', { name: "Arrêter l'aperçu" }));
    expect(p.onStopPreview).toHaveBeenCalled();
    expect(p.onPreview).not.toHaveBeenCalled();
  });

  it('hides sound options in vibration-only mode', async () => {
    await renderWithTheme(
      <AlarmSettingsScreen {...props({ settings: { ...settings, output: 'vibration' } })} />,
    );
    expect(screen.queryByRole('radio', { name: 'Carillon doux' })).not.toBeOnTheScreen();
    expect(screen.queryByRole('checkbox', { name: /écouteurs/ })).not.toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Crescendo' })).toBeOnTheScreen();
  });

  it('wires output, headphones, escalation and the safety-net test', async () => {
    const p = props();
    await renderWithTheme(<AlarmSettingsScreen {...p} />);
    const user = userEvent.setup();
    await user.press(screen.getByRole('radio', { name: 'Vibration. Silencieux.' }));
    await user.press(screen.getByRole('checkbox', { name: /^Son seulement/ }));
    await user.press(screen.getByRole('checkbox', { name: /^Si je ne réagis pas/ }));
    await user.press(screen.getByRole('button', { name: "Tester l'alarme de secours" }));
    expect(p.onChangeOutput).toHaveBeenCalledWith('vibration');
    expect(p.onChangeHeadphonesOnly).toHaveBeenCalledWith(false);
    expect(p.onChangeEscalation).toHaveBeenCalledWith(false);
    expect(p.onTestSafetyNet).toHaveBeenCalled();
    expect(screen.getByText(/Alarmes et minuteurs/)).toBeOnTheScreen();
  });
});
