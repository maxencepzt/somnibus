import { screen, userEvent } from '@testing-library/react-native';

import { renderWithTheme } from '../testing/render';
import { IconButton } from './IconButton';
import { LinkButton } from './LinkButton';
import { PrimaryButton } from './PrimaryButton';
import { Screen } from './Screen';
import { Text } from './Text';

describe('Screen', () => {
  it('renders a header title, a back button and a pinned footer', async () => {
    const onBack = jest.fn();
    await renderWithTheme(
      <Screen
        title="Quelle ligne ?"
        onBack={onBack}
        headerRight={<IconButton glyph="⚙︎" accessibilityLabel="Réglages" onPress={jest.fn()} />}
        footer={<PrimaryButton label="Continuer" onPress={jest.fn()} />}
      >
        <Text>Contenu</Text>
      </Screen>,
    );
    expect(screen.getByRole('header', { name: 'Quelle ligne ?' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Réglages' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Continuer' })).toBeOnTheScreen();
    expect(screen.getByText('Contenu')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Retour' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('has no back button when there is nowhere to go', async () => {
    await renderWithTheme(
      <Screen title="Somnibus">
        <Text>Contenu</Text>
      </Screen>,
    );
    expect(screen.queryByRole('button', { name: 'Retour' })).not.toBeOnTheScreen();
  });
});

describe('IconButton and LinkButton', () => {
  it('give 48 pt touch targets with explicit labels', async () => {
    const onLink = jest.fn();
    await renderWithTheme(
      <>
        <IconButton glyph="⚙︎" accessibilityLabel="Réglages" onPress={jest.fn()} />
        <LinkButton label="Plus tard" onPress={onLink} accessibilityHint="Passe cette étape" />
      </>,
    );
    expect(screen.getByRole('button', { name: 'Réglages' })).toHaveStyle({ width: 48, height: 48 });
    const link = screen.getByRole('button', { name: 'Plus tard' });
    expect(link).toHaveStyle({ minHeight: 48 });
    await userEvent.setup().press(link);
    expect(onLink).toHaveBeenCalled();
  });
});
