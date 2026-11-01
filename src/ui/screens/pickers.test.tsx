import { screen, userEvent } from '@testing-library/react-native';

import { renderWithTheme } from '../testing/render';
import { DestinationPickerScreen } from './DestinationPickerScreen';
import { LinePickerScreen, type LineGroup, type PickerLine } from './LinePickerScreen';

const m1: PickerLine = { id: 'L1', mode: 'metro', shortName: '1', color: '#FFCD00' };
const m13: PickerLine = { id: 'L13', mode: 'metro', shortName: '13', color: '#6EC4E8' };
const rerA: PickerLine = { id: 'RA', mode: 'rer', shortName: 'A', color: '#EB2132' };
const rerB: PickerLine = { id: 'RB', mode: 'rer', shortName: 'B', color: '#5291CE' };
const groups: LineGroup[] = [
  { title: 'Métro', lines: [m1, m13] },
  { title: 'RER', lines: [rerA, rerB] },
];

describe('LinePickerScreen', () => {
  it('shows recent lines and groups as named badge buttons', async () => {
    await renderWithTheme(
      <LinePickerScreen
        recent={[rerB]}
        groups={groups}
        onSelectLine={jest.fn()}
        onBack={jest.fn()}
      />,
    );
    expect(screen.getByRole('header', { name: /Quelle ligne/ })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Récentes' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Métro' })).toBeOnTheScreen();
    expect(screen.getAllByRole('button', { name: 'RER B' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Métro ligne 13' })).toHaveStyle({ minHeight: 56 });
  });

  it('selects a line in one tap', async () => {
    const onSelectLine = jest.fn();
    await renderWithTheme(
      <LinePickerScreen
        recent={[]}
        groups={groups}
        onSelectLine={onSelectLine}
        onBack={jest.fn()}
      />,
    );
    await userEvent.setup().press(screen.getByRole('button', { name: 'Métro ligne 1' }));
    expect(onSelectLine).toHaveBeenCalledWith('L1');
  });

  it('filters lines from the search field, without opening the keyboard first', async () => {
    await renderWithTheme(
      <LinePickerScreen
        recent={[rerB]}
        groups={groups}
        onSelectLine={jest.fn()}
        onBack={jest.fn()}
      />,
    );
    const field = screen.getByLabelText('Rechercher une ligne');
    expect(field).not.toHaveProp('autoFocus', true);
    const user = userEvent.setup();
    await user.type(field, 'rer a');
    expect(screen.getByRole('header', { name: 'Résultats' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'RER A' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Métro ligne 1' })).not.toBeOnTheScreen();
    await user.clear(field);
    await user.type(field, 'zz');
    expect(screen.getByText('Aucune ligne pour « zz ».')).toBeOnTheScreen();
  });

  it('goes back', async () => {
    const onBack = jest.fn();
    await renderWithTheme(
      <LinePickerScreen recent={[]} groups={groups} onSelectLine={jest.fn()} onBack={onBack} />,
    );
    await userEvent.setup().press(screen.getByRole('button', { name: 'Retour' }));
    expect(onBack).toHaveBeenCalled();
  });
});

describe('DestinationPickerScreen', () => {
  const stations = [
    { id: 'cv', name: 'Château de Vincennes' },
    { id: 'na', name: 'Nation', isHere: true },
    { id: 'rd', name: 'Reuilly–Diderot' },
  ];

  it('lists stations in line order and marks the nearest one « ici »', async () => {
    await renderWithTheme(
      <DestinationPickerScreen
        line={m1}
        stations={stations}
        onSelectStation={jest.fn()}
        onBack={jest.fn()}
      />,
    );
    expect(screen.getByRole('header', { name: /Où descends-tu/ })).toBeOnTheScreen();
    expect(screen.getByRole('text', { name: 'Métro ligne 1' })).toBeOnTheScreen();
    const rows = screen.getAllByRole('button', { name: /^(Château|Nation|Reuilly)/ });
    expect(rows.map((r) => r.props.accessibilityLabel)).toEqual([
      'Château de Vincennes',
      'Nation, tu es ici',
      'Reuilly–Diderot',
    ]);
  });

  it('picks a station and filters by name', async () => {
    const onSelectStation = jest.fn();
    await renderWithTheme(
      <DestinationPickerScreen
        line={m1}
        stations={stations}
        onSelectStation={onSelectStation}
        onBack={jest.fn()}
      />,
    );
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Rechercher une station'), 'chateau');
    expect(screen.queryByRole('button', { name: /^Nation/ })).not.toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Château de Vincennes' }));
    expect(onSelectStation).toHaveBeenCalledWith('cv');
  });

  it('can be used to change the departure', async () => {
    await renderWithTheme(
      <DestinationPickerScreen
        purpose="origin"
        line={m1}
        stations={stations}
        onSelectStation={jest.fn()}
        onBack={jest.fn()}
      />,
    );
    expect(screen.getByRole('header', { name: /D'où pars-tu/ })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Nation, tu es ici' })).toHaveProp(
      'accessibilityHint',
      'Choisir comme départ.',
    );
  });
});
