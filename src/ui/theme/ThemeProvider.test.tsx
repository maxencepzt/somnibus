import { act, render, renderHook, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Text } from 'react-native';
import * as RN from 'react-native';

import { createTheme, ThemeProvider, useTheme } from './ThemeProvider';
import { darkColors, lightColors } from './tokens';

function Probe() {
  const theme = useTheme();
  return <Text>{`${theme.scheme} ${theme.fontScale} ${String(theme.largeText)}`}</Text>;
}

describe('createTheme', () => {
  it('zeroes animation durations when reduce motion is on', () => {
    expect(createTheme({ scheme: 'dark', reduceMotion: true }).durations).toEqual({
      fast: 0,
      normal: 0,
    });
    expect(createTheme({ scheme: 'dark' }).durations).toEqual({ fast: 150, normal: 250 });
  });

  it('switches to large-text layouts from a 1.3 font scale', () => {
    expect(createTheme({ scheme: 'light', fontScale: 1.2 }).largeText).toBe(false);
    expect(createTheme({ scheme: 'light', fontScale: 1.3 }).largeText).toBe(true);
  });
});

describe('ThemeProvider', () => {
  afterEach(() => jest.restoreAllMocks());

  it('follows the system color scheme', async () => {
    jest.spyOn(RN, 'useColorScheme').mockReturnValue('dark');
    const { result } = await renderHook(() => useTheme(), { wrapper: ThemeProvider });
    expect(result.current.colors).toBe(darkColors);
  });

  it('defaults to dark when the system scheme is unknown', async () => {
    jest.spyOn(RN, 'useColorScheme').mockReturnValue(null);
    const { result } = await renderHook(() => useTheme(), { wrapper: ThemeProvider });
    expect(result.current.scheme).toBe('dark');
  });

  it('accepts a forced scheme', async () => {
    await render(
      <ThemeProvider scheme="light">
        <Probe />
      </ThemeProvider>,
    );
    expect(screen.getByText(/^light /)).toBeOnTheScreen();
    expect(createTheme({ scheme: 'light' }).colors).toBe(lightColors);
  });

  it('exposes the system font scale', async () => {
    jest
      .spyOn(RN.Dimensions, 'get')
      .mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 1.5 });
    await render(
      <ThemeProvider scheme="dark">
        <Probe />
      </ThemeProvider>,
    );
    expect(screen.getByText('dark 1.5 true')).toBeOnTheScreen();
  });

  it('tracks the reduce motion setting', async () => {
    let emit: (enabled: boolean) => void = () => undefined;
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation((_event, handler) => {
      emit = handler as (enabled: boolean) => void;
      return { remove: jest.fn() } as unknown as ReturnType<
        typeof AccessibilityInfo.addEventListener
      >;
    });
    const { result } = await renderHook(() => useTheme(), { wrapper: ThemeProvider });
    expect(result.current.reduceMotion).toBe(true);
    await act(async () => emit(false));
    expect(result.current.reduceMotion).toBe(false);
  });

  it('throws a helpful error outside the provider', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(renderHook(() => useTheme())).rejects.toThrow(/ThemeProvider/);
  });
});
