import { screen } from '@testing-library/react-native';

import { renderWithTheme } from '../testing/render';
import { LineBadge, lineAccessibilityLabel } from './LineBadge';

describe('lineAccessibilityLabel', () => {
  it.each([
    [{ mode: 'metro', shortName: '1' }, 'Métro ligne 1'],
    [{ mode: 'metro', shortName: '3b' }, 'Métro ligne 3 bis'],
    [{ mode: 'rer', shortName: 'B' }, 'RER B'],
    [{ mode: 'train', shortName: 'H' }, 'Train ligne H'],
    [{ mode: 'tram', shortName: 'T3a' }, 'Tram T3a'],
    [{ mode: 'bus', shortName: '38' }, 'Bus 38'],
  ] as const)('%j → %s', (line, label) => {
    expect(lineAccessibilityLabel(line)).toBe(label);
  });
});

describe('LineBadge', () => {
  it('shows the line number and reads the full line name', async () => {
    await renderWithTheme(<LineBadge line={{ mode: 'metro', shortName: '1', color: '#FFCD00' }} />);
    expect(screen.getByText('1')).toBeOnTheScreen();
    expect(screen.getByRole('text', { name: 'Métro ligne 1' })).toBeOnTheScreen();
  });

  it('picks a readable text color instead of a poor one from the data', async () => {
    await renderWithTheme(
      <LineBadge line={{ mode: 'rer', shortName: 'B', color: '#5291CE', textColor: '#FFFFFF' }} />,
    );
    expect(screen.getByText('B')).toHaveStyle({ color: '#000000' });
  });

  it('keeps the data text color when it is readable', async () => {
    await renderWithTheme(
      <LineBadge
        line={{ mode: 'metro', shortName: '2', color: '#003CA6', textColor: '#FFFFFF' }}
      />,
    );
    expect(screen.getByText('2')).toHaveStyle({ color: '#FFFFFF' });
  });

  it('is round for the metro and square for the RER', async () => {
    await renderWithTheme(
      <>
        <LineBadge size="lg" line={{ mode: 'metro', shortName: '1', color: '#FFCD00' }} />
        <LineBadge size="lg" line={{ mode: 'rer', shortName: 'A', color: '#EB2132' }} />
      </>,
    );
    expect(screen.getByRole('text', { name: 'Métro ligne 1' })).toHaveStyle({ borderRadius: 28 });
    expect(screen.getByRole('text', { name: 'RER A' })).toHaveStyle({ borderRadius: 8 });
  });

  it('can be hidden from screen readers when its parent already names the line', async () => {
    await renderWithTheme(
      <LineBadge decorative line={{ mode: 'metro', shortName: '1', color: '#FFCD00' }} />,
    );
    expect(screen.queryByRole('text', { name: 'Métro ligne 1' })).not.toBeOnTheScreen();
  });
});
