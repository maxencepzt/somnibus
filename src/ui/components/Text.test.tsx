import { screen } from '@testing-library/react-native';

import { renderWithTheme } from '../testing/render';
import { darkColors, lightColors } from '../theme';
import { Text } from './Text';

describe('Text', () => {
  it('applies the variant and the semantic color of the current theme', async () => {
    await renderWithTheme(
      <Text variant="title" color="textMuted">
        Mes trajets
      </Text>,
      { scheme: 'light' },
    );
    expect(screen.getByText('Mes trajets')).toHaveStyle({
      fontSize: 28,
      fontWeight: '700',
      color: lightColors.textMuted,
    });
  });

  it('defaults to body text in the text color', async () => {
    await renderWithTheme(<Text>Bonjour</Text>);
    expect(screen.getByText('Bonjour')).toHaveStyle({ fontSize: 17, color: darkColors.text });
  });

  it('lets body text grow without limit but caps giant styles', async () => {
    await renderWithTheme(
      <>
        <Text>courant</Text>
        <Text variant="display">3</Text>
      </>,
    );
    expect(screen.getByText('courant')).toHaveProp('maxFontSizeMultiplier', 0);
    expect(screen.getByText('3')).toHaveProp('maxFontSizeMultiplier', 1.3);
  });
});
