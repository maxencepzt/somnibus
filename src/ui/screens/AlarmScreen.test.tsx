import { screen, userEvent } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { renderWithTheme } from '../testing/render';
import { colors } from '../theme';
import { AlarmScreen } from './AlarmScreen';

describe('AlarmScreen', () => {
  afterEach(() => jest.restoreAllMocks());

  const render = (onAcknowledge = jest.fn()) =>
    renderWithTheme(
      <AlarmScreen
        title="Descends à"
        stationName="La Défense"
        detail="dans 1 arrêt"
        onAcknowledge={onAcknowledge}
      />,
    );

  it('announces the station as soon as it appears', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await render();
    expect(announce).toHaveBeenCalledWith('Descends à La Défense, dans 1 arrêt');
  });

  it('shows the station name huge, on two lines at most', async () => {
    await render();
    const name = screen.getByText('La Défense');
    expect(name).toHaveProp('numberOfLines', 2);
    expect(name).toHaveProp('adjustsFontSizeToFit', true);
    expect(name).toHaveStyle({ fontSize: 64, color: colors.dark.onAlarm });
    expect(
      screen.getByRole('header', { name: 'Descends à La Défense, dans 1 arrêt' }),
    ).toBeOnTheScreen();
  });

  it('has exactly one action: « Je suis réveillé »', async () => {
    const onAcknowledge = jest.fn();
    await render(onAcknowledge);
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    await userEvent.setup().press(screen.getByRole('button', { name: 'Je suis réveillé' }));
    expect(onAcknowledge).toHaveBeenCalledTimes(1);
  });

  it('keeps the same high-contrast colors in the light theme', async () => {
    await renderWithTheme(
      <AlarmScreen
        title="Descends à"
        stationName="Nation"
        detail="maintenant"
        onAcknowledge={jest.fn()}
      />,
      { scheme: 'light' },
    );
    expect(screen.getByText('Nation')).toHaveStyle({ color: colors.light.onAlarm });
  });
});

describe('AlarmScreen notice', () => {
  it('says when the alarm could not play, and announces it', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await renderWithTheme(
      <AlarmScreen
        title="Descends à"
        stationName="La Défense"
        detail="dans 1 arrêt"
        notice="L'alarme n'a pas pu jouer : l'alarme de secours sonne dans quelques secondes."
        onAcknowledge={jest.fn()}
      />,
    );
    expect(screen.getByText(/alarme de secours sonne dans quelques secondes/)).toBeOnTheScreen();
    expect(announce).toHaveBeenCalledWith(expect.stringMatching(/n'a pas pu jouer/));
    announce.mockRestore();
  });
});
