import { fireEvent, screen, userEvent } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { renderWithTheme } from '../testing/render';
import { Banner } from './Banner';
import { PermissionStep } from './PermissionStep';
import { Sheet } from './Sheet';
import { Text } from './Text';

describe('Sheet', () => {
  afterEach(() => jest.restoreAllMocks());

  it('shows its content when visible and closes from the scrim', async () => {
    const onDismiss = jest.fn();
    await renderWithTheme(
      <Sheet visible onDismiss={onDismiss}>
        <Text>Aucun écouteur connecté</Text>
      </Sheet>,
    );
    expect(screen.getByText('Aucun écouteur connecté')).toBeOnTheScreen();
    // Le voile est hors de la zone modale pour VoiceOver : on l'atteint comme un doigt.
    await userEvent
      .setup()
      .press(screen.getByRole('button', { name: 'Fermer', includeHiddenElements: true }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('closes with the screen reader escape gesture', async () => {
    const onDismiss = jest.fn();
    await renderWithTheme(
      <Sheet visible onDismiss={onDismiss} testID="sheet">
        <Text>Contenu</Text>
      </Sheet>,
    );
    await fireEvent(screen.getByTestId('sheet'), 'accessibilityEscape');
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('renders nothing when hidden', async () => {
    await renderWithTheme(
      <Sheet visible={false}>
        <Text>Caché</Text>
      </Sheet>,
    );
    expect(screen.queryByText('Caché')).not.toBeOnTheScreen();
  });

  it('has no close target when it cannot be dismissed', async () => {
    await renderWithTheme(
      <Sheet visible>
        <Text>Bloquant</Text>
      </Sheet>,
    );
    expect(
      screen.queryByRole('button', { name: 'Fermer', includeHiddenElements: true }),
    ).not.toBeOnTheScreen();
  });

  it('slides in, or appears instantly with reduce motion', async () => {
    await renderWithTheme(
      <Sheet visible testID="sheet">
        <Text>A</Text>
      </Sheet>,
    );
    expect(screen.getByTestId('sheet', { includeHiddenElements: true })).toBeOnTheScreen();
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await renderWithTheme(
      <Sheet visible>
        <Text>B</Text>
      </Sheet>,
    );
    expect(screen.getByText('B')).toBeOnTheScreen();
  });
});

describe('Banner', () => {
  it('says « Attention » in words and offers its action', async () => {
    const onAction = jest.fn();
    await renderWithTheme(
      <Banner
        title="Localisation « Toujours » désactivée"
        message="Le réveil peut échouer si l'app est fermée."
        actionLabel="Corriger"
        onAction={onAction}
      />,
    );
    expect(
      screen.getByLabelText(
        "Attention : Localisation « Toujours » désactivée. Le réveil peut échouer si l'app est fermée.",
      ),
    ).toBeOnTheScreen();
    const action = screen.getByRole('button', { name: 'Corriger' });
    expect(action).toHaveStyle({ minHeight: 48 });
    expect(screen.getByText('Corriger ›')).toBeOnTheScreen();
    await userEvent.setup().press(action);
    expect(onAction).toHaveBeenCalled();
  });

  it('has no warning wording in the info tone', async () => {
    await renderWithTheme(<Banner tone="info" title="Trajet lancé" />);
    expect(screen.getByLabelText('Trajet lancé')).toBeOnTheScreen();
  });
});

describe('PermissionStep', () => {
  it('explains before asking, with step position and actions', async () => {
    const onPrimary = jest.fn();
    const onSecondary = jest.fn();
    await renderWithTheme(
      <PermissionStep
        step={1}
        total={4}
        illustration="📍"
        title="Suivre ton trajet"
        body="Somnibus suit ta position pendant le trajet."
        primaryLabel="Autoriser"
        onPrimary={onPrimary}
        secondaryLabel="Plus tard"
        onSecondary={onSecondary}
      />,
    );
    expect(screen.getByLabelText('Étape 1 sur 4')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Suivre ton trajet' })).toBeOnTheScreen();
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Autoriser' }));
    await user.press(screen.getByRole('button', { name: 'Plus tard' }));
    expect(onPrimary).toHaveBeenCalled();
    expect(onSecondary).toHaveBeenCalled();
  });

  it('shows what will not work after a refusal', async () => {
    await renderWithTheme(
      <PermissionStep
        step={1}
        total={4}
        illustration="📍"
        title="Suivre ton trajet"
        body="…"
        deniedMessage="Seule l'alarme de secours fonctionnera."
        primaryLabel="Ouvrir les réglages"
        onPrimary={jest.fn()}
      />,
    );
    expect(screen.getByText("Seule l'alarme de secours fonctionnera.")).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Ouvrir les réglages' })).toBeOnTheScreen();
  });
});
