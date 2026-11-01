import { screen, userEvent } from '@testing-library/react-native';

import { renderWithTheme } from '../testing/render';
import { PreflightSheet, type PreflightIssueView } from './PreflightSheet';

const noHeadphones: PreflightIssueView = {
  id: 'headphones',
  icon: '🎧',
  title: 'Aucun écouteur connecté',
  message: 'En mode « écouteurs seulement », tu seras réveillé par vibration uniquement.',
  blocking: false,
};

const locationDenied: PreflightIssueView = {
  id: 'location',
  icon: '📍',
  title: 'Localisation refusée',
  message: 'Somnibus ne peut pas suivre le trajet.',
  blocking: true,
};

describe('PreflightSheet', () => {
  it('explains a non-blocking issue and lets the user leave anyway', async () => {
    const onProceed = jest.fn();
    const onFix = jest.fn();
    await renderWithTheme(
      <PreflightSheet
        visible
        issues={[noHeadphones]}
        proceedLabel="Partir en vibration"
        fixLabel="Choisir une autre alarme"
        onProceed={onProceed}
        onFix={onFix}
        onDismiss={jest.fn()}
      />,
    );
    expect(screen.getByRole('header', { name: 'Aucun écouteur connecté' })).toBeOnTheScreen();
    expect(screen.getByText(/vibration uniquement/)).toBeOnTheScreen();
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Partir en vibration' }));
    await user.press(screen.getByRole('button', { name: 'Choisir une autre alarme' }));
    expect(onProceed).toHaveBeenCalled();
    expect(onFix).toHaveBeenCalled();
  });

  it('offers no way to leave when an issue is blocking', async () => {
    const onFix = jest.fn();
    await renderWithTheme(
      <PreflightSheet
        visible
        issues={[locationDenied, noHeadphones]}
        fixLabel="Ouvrir les réglages"
        onProceed={jest.fn()}
        onFix={onFix}
        onDismiss={jest.fn()}
      />,
    );
    expect(screen.getByText('Le trajet ne peut pas démarrer.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /Partir/ })).not.toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Ouvrir les réglages' }));
    expect(onFix).toHaveBeenCalled();
  });

  it('is hidden when not visible', async () => {
    await renderWithTheme(
      <PreflightSheet
        visible={false}
        issues={[noHeadphones]}
        onProceed={jest.fn()}
        onFix={jest.fn()}
        onDismiss={jest.fn()}
      />,
    );
    expect(screen.queryByText('Aucun écouteur connecté')).not.toBeOnTheScreen();
  });
});
