import { screen, userEvent } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';

import { renderWithTheme } from '../testing/render';
import { PrimaryButton } from './PrimaryButton';

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light' },
  NotificationFeedbackType: { Success: 'success' },
}));

describe('PrimaryButton', () => {
  beforeEach(() => jest.clearAllMocks());

  it('is an accessible 64 pt button', async () => {
    await renderWithTheme(
      <PrimaryButton
        label="Me réveiller"
        onPress={jest.fn()}
        accessibilityHint="Lance le trajet"
      />,
    );
    const button = screen.getByRole('button', { name: 'Me réveiller' });
    expect(button).toHaveStyle({ minHeight: 64 });
    expect(button).toHaveProp('accessibilityHint', 'Lance le trajet');
  });

  it('calls onPress with a light haptic', async () => {
    const onPress = jest.fn();
    await renderWithTheme(<PrimaryButton label="Me réveiller" onPress={onPress} />);
    await userEvent.setup().press(screen.getByRole('button', { name: 'Me réveiller' }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalledWith('light');
  });

  it('does nothing when disabled', async () => {
    const onPress = jest.fn();
    await renderWithTheme(<PrimaryButton label="Me réveiller" onPress={onPress} disabled />);
    const button = screen.getByRole('button', { name: 'Me réveiller' });
    expect(button).toBeDisabled();
    await userEvent.setup().press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('can skip the haptic', async () => {
    await renderWithTheme(<PrimaryButton label="OK" onPress={jest.fn()} haptic={false} />);
    await userEvent.setup().press(screen.getByRole('button', { name: 'OK' }));
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
  });
});
