import { act, fireEvent, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { renderWithTheme } from '../testing/render';
import { HoldToConfirmButton } from './HoldToConfirmButton';

jest.mock('react-native-reanimated', () => jest.requireActual('@/ui/testing/reanimatedMock'));

describe('HoldToConfirmButton', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  async function setup() {
    const onConfirm = jest.fn();
    await renderWithTheme(
      <HoldToConfirmButton label="Arrêter le trajet" onConfirm={onConfirm} testID="stop" />,
    );
    return { onConfirm, button: screen.getByRole('button', { name: 'Arrêter le trajet' }) };
  }

  it('exposes a button with a hint and an activate action', async () => {
    const { button } = await setup();
    expect(button).toHaveProp('accessibilityHint', 'Maintiens appuyé une seconde pour confirmer.');
    expect(button).toHaveProp('accessibilityActions', [
      { name: 'activate', label: 'Arrêter le trajet' },
    ]);
    expect(button).toHaveStyle({ minHeight: 64 });
    expect(screen.getByText('Maintenir 1 seconde')).toBeOnTheScreen();
  });

  it('confirms after a 1 s hold and fills up while holding', async () => {
    const { button, onConfirm } = await setup();
    await fireEvent(button, 'pressIn');
    expect(screen.getByText('Maintiens…')).toBeOnTheScreen();
    expect(screen.getByTestId('stop-fill')).toHaveStyle({ width: '100%' });
    await act(async () => {
      jest.advanceTimersByTime(999);
    });
    expect(onConfirm).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Arrêter le trajet')).toBeOnTheScreen();
  });

  it('does not confirm when released early', async () => {
    const { button, onConfirm } = await setup();
    await fireEvent(button, 'pressIn');
    await act(async () => {
      jest.advanceTimersByTime(600);
    });
    await fireEvent(button, 'pressOut');
    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByText('Arrêter le trajet')).toBeOnTheScreen();
  });

  it('confirms immediately through the screen reader activate action', async () => {
    const { button, onConfirm } = await setup();
    await fireEvent(button, 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('skips the fill animation when reduce motion is on, but still requires the hold', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const { button, onConfirm } = await setup();
    await fireEvent(button, 'pressIn');
    expect(screen.getByTestId('stop-fill')).toHaveStyle({ width: '0%' });
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
