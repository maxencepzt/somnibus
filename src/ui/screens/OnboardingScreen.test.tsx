import { screen, userEvent } from '@testing-library/react-native';

import { renderWithTheme } from '../testing/render';
import { OnboardingScreen, type OnboardingScreenProps } from './OnboardingScreen';

function props(overrides: Partial<OnboardingScreenProps> = {}): OnboardingScreenProps {
  return {
    permission: 'locationForeground',
    step: 1,
    total: 4,
    status: 'notAsked',
    platform: 'android',
    onAllow: jest.fn(),
    onLater: jest.fn(),
    onOpenSettings: jest.fn(),
    onContinue: jest.fn(),
    ...overrides,
  };
}

describe('OnboardingScreen', () => {
  it('explains the permission before asking for it', async () => {
    const p = props();
    await renderWithTheme(<OnboardingScreen {...p} />);
    expect(screen.getByLabelText('Étape 1 sur 4')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Suivre ton trajet' })).toBeOnTheScreen();
    expect(screen.getByText(/Rien n'est envoyé nulle part/)).toBeOnTheScreen();
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Autoriser' }));
    await user.press(screen.getByRole('button', { name: 'Plus tard' }));
    expect(p.onAllow).toHaveBeenCalled();
    expect(p.onLater).toHaveBeenCalled();
  });

  it('says clearly what will not work after a refusal', async () => {
    const p = props({ status: 'denied' });
    await renderWithTheme(<OnboardingScreen {...p} />);
    expect(
      screen.getByText(/Seule l'alarme de secours à heure fixe fonctionnera/),
    ).toBeOnTheScreen();
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Ouvrir les réglages' }));
    await user.press(screen.getByRole('button', { name: 'Continuer' }));
    expect(p.onOpenSettings).toHaveBeenCalled();
    expect(p.onContinue).toHaveBeenCalled();
    expect(p.onAllow).not.toHaveBeenCalled();
  });

  it.each([
    ['locationAlways', 'Même si l’app est fermée'],
    ['notifications', 'Te prévenir'],
    ['alarms', 'Alarme de secours'],
    ['exactAlarm', 'Alarme de secours'],
    ['fullScreenIntent', 'Alarme plein écran'],
    ['batteryOptimization', 'Rester actif'],
  ] as const)('has a screen for %s', async (permission, title) => {
    await renderWithTheme(<OnboardingScreen {...props({ permission })} />);
    expect(screen.getByRole('header', { name: title })).toBeOnTheScreen();
  });

  it('gives Samsung-specific battery instructions', async () => {
    await renderWithTheme(
      <OnboardingScreen
        {...props({ permission: 'batteryOptimization', step: 6, manufacturer: 'samsung' })}
      />,
    );
    expect(screen.getByText(/Applis jamais en veille/)).toBeOnTheScreen();
  });

  it('explains why « Always » location matters on iOS', async () => {
    await renderWithTheme(
      <OnboardingScreen {...props({ permission: 'locationAlways', platform: 'ios' })} />,
    );
    expect(screen.getByText(/il le relance à l'approche/)).toBeOnTheScreen();
  });

  it('adapts the alarm wording to iOS', async () => {
    await renderWithTheme(
      <OnboardingScreen {...props({ permission: 'alarms', platform: 'ios', total: 3, step: 3 })} />,
    );
    expect(screen.getByText(/vraie alarme de l'iPhone/)).toBeOnTheScreen();
    expect(screen.getByLabelText('Étape 3 sur 3')).toBeOnTheScreen();
  });
});
